import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ITEM_STATUS, Item } from '../src/models/Item.js';
import { Review } from '../src/models/Review.js';
import {
  CANCELLATION_REASON,
  PAYMENT_STATUS,
  RENTAL_STATUS,
  Transaction,
} from '../src/models/Transaction.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { deleteReview, submitReview } from '../src/services/reviewService.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase, TEST_ENV } from './setup/testDb.js';

function createBarrier() {
  let releaseFn;
  let reachedFn;
  const promise = new Promise((resolve) => {
    releaseFn = resolve;
  });
  const reachedPromise = new Promise((resolve) => {
    reachedFn = resolve;
  });
  return {
    notifyReached: () => reachedFn(),
    waitForReached: () => reachedPromise,
    wait: () => promise,
    release: () => releaseFn(),
  };
}

describe('Module 6 Part A: Reviews & Admin Moderation', () => {
  let app;
  let adminToken;
  let owner;
  let borrower;
  let thirdParty;
  let item1Id;
  let item2Id;

  async function createCustomer({ fullName, phoneNumber, aadhaar }) {
    await request(app).post('/register').send({
      userFullName: fullName,
      userPassword: 'Password@123',
      phoneNumber,
      userDob: '1997-04-12',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
    });
    const login = await request(app).post('/login').send({
      phoneNumber,
      userPassword: 'Password@123',
    });
    const profile = await request(app)
      .get('/profile')
      .set('Authorization', `Bearer ${login.body.token}`);
    await request(app)
      .post('/profile/verify-aadhaar')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ userAadhaar: aadhaar });
    return { userId: profile.body.userId, token: login.body.token, fullName };
  }

  async function createTx({ item = item1Id, borrowerId = borrower.userId, status, reason = CANCELLATION_REASON.NONE }) {
    return Transaction.create({
      paymentStatus: PAYMENT_STATUS.PAID,
      rentalStatus: status,
      cancellationReason: reason,
      item,
      borrower: borrowerId,
      owner: owner.userId,
      rentTime: '2026-12-10T10:00:00',
      rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
      returnTime: '2026-12-12T10:00:00',
      returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
      transactionTime: '2026-12-06T16:00:00',
      transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
      totalCostPaise: 100000,
      securityDepositSnapshotPaise: 50000,
      quantity: 1,
    });
  }

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp(TEST_ENV);
  });

  beforeEach(async () => {
    await clearTestDatabase();

    const adminHash = await bcrypt.hash('AdminPass@123', 10);
    const admin = await User.create({
      userFullName: 'Admin User',
      userPassword: adminHash,
      phoneNumber: '9111111111',
      userDob: '1990-01-01',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
      role: USER_ROLES.ADMIN,
      accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
    });
    adminToken = (
      await request(app).post('/admin/login').send({
        adminId: admin._id.toString(),
        password: 'AdminPass@123',
      })
    ).body.token;

    owner = await createCustomer({
      fullName: 'Owner Sharma',
      phoneNumber: '9876543210',
      aadhaar: '111122223333',
    });
    borrower = await createCustomer({
      fullName: 'Borrower Verma',
      phoneNumber: '9876543211',
      aadhaar: '444455556666',
    });
    thirdParty = await createCustomer({
      fullName: 'Stranger Singh',
      phoneNumber: '9876543212',
      aadhaar: '777788889999',
    });

    item1Id = (
      await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Drone DJI',
          categorySet: [],
          itemQuantity: 2,
          pricePerDay: 500,
          securityDeposit: 500,
        })
    ).body.itemId;

    item2Id = (
      await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Tripod Pro',
          categorySet: [],
          itemQuantity: 2,
          pricePerDay: 200,
          securityDeposit: 100,
        })
    ).body.itemId;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('allows borrower & owner reviews on COMPLETED/RETURNED rentals, filters owner review from public item listing, and enforces max 2', async () => {
    const completedTx = await createTx({
      status: RENTAL_STATUS.CLOSED,
      reason: CANCELLATION_REASON.COMPLETED,
    });
    const returnedTx = await createTx({
      item: item2Id,
      status: RENTAL_STATUS.RETURNED,
      reason: CANCELLATION_REASON.NONE,
    });

    // Borrower reviews completed CLOSED rental (without itemId, matching HistoryPage.jsx)
    const borrowerRes = await request(app)
      .post('/api/reviews/add')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({
        transactionId: completedTx._id.toString(),
        rating: 5,
        comment: 'Smooth drone rental!',
      });
    expect(borrowerRes.status).toBe(201);
    expect(borrowerRes.body).toEqual({
      reviewId: expect.any(String),
      transactionId: completedTx._id.toString(),
      rating: 5,
      comment: 'Smooth drone rental!',
      reviewerId: borrower.userId,
      reviewerName: 'Borrower Verma',
      itemId: item1Id,
    });

    // Owner also reviews same completed rental
    const ownerRes = await request(app)
      .post('/api/reviews/add')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        transactionId: completedTx._id.toString(),
        itemId: item1Id,
        rating: 5,
        comment: 'Returned on time!',
      });
    expect(ownerRes.status).toBe(201);

    // Duplicate by same user blocked (409)
    const dupBorrower = await request(app)
      .post('/api/reviews/add')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({
        transactionId: completedTx._id.toString(),
        rating: 4,
        comment: 'Second try',
      });
    expect(dupBorrower.status).toBe(409);

    // Borrower reviews RETURNED rental on item2 (4 stars)
    const retRev = await request(app)
      .post('/api/reviews/add')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({
        transactionId: returnedTx._id.toString(),
        rating: 4,
        comment: 'Sturdy tripod',
      });
    expect(retRev.status).toBe(201);

    // Public item listing for item1 excludes owner review (Spring Boot visibility behavior)
    const publicItemReviews = await request(app).get(`/api/reviews/item/${item1Id}`);
    expect(publicItemReviews.status).toBe(200);
    expect(publicItemReviews.body).toHaveLength(1);
    expect(publicItemReviews.body[0].reviewerId).toBe(borrower.userId);

    // Admin listing returns ALL 3 reviews (borrower + owner)
    const userAdminDenied = await request(app)
      .get('/admin/reviews')
      .set('Authorization', `Bearer ${borrower.token}`);
    expect(userAdminDenied.status).toBe(403);

    const adminReviews = await request(app)
      .get('/admin/reviews')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminReviews.status).toBe(200);
    expect(adminReviews.body).toHaveLength(3);
  });

  it('blocks unauthorized users, wrong item, non-completed states, invalid ratings/comment, missing tx, and deleted item', async () => {
    const pendingTx = await createTx({ status: RENTAL_STATUS.PENDING_APPROVAL });
    const rejectedTx = await createTx({
      status: RENTAL_STATUS.REJECTED,
      reason: CANCELLATION_REASON.OWNER_REJECTED,
    });
    const cancelledTx = await createTx({
      status: RENTAL_STATUS.CLOSED,
      reason: CANCELLATION_REASON.BORROWER_CANCELLED,
    });
    const completedTx = await createTx({
      status: RENTAL_STATUS.CLOSED,
      reason: CANCELLATION_REASON.COMPLETED,
    });

    // Unauthenticated rejected (401)
    expect(
      (await request(app).post('/api/reviews/add').send({ transactionId: completedTx._id, rating: 5 })).status
    ).toBe(401);

    // Third party blocked (403)
    const strangerRes = await request(app)
      .post('/api/reviews/add')
      .set('Authorization', `Bearer ${thirdParty.token}`)
      .send({ transactionId: completedTx._id.toString(), rating: 5, comment: 'Hijack' });
    expect(strangerRes.status).toBe(403);

    // Wrong itemId rejected (409)
    const wrongItemRes = await request(app)
      .post('/api/reviews/add')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({ transactionId: completedTx._id.toString(), itemId: item2Id, rating: 5 });
    expect(wrongItemRes.status).toBe(409);

    // Non-eligible statuses rejected (409)
    for (const badTx of [pendingTx, rejectedTx, cancelledTx]) {
      const r = await request(app)
        .post('/api/reviews/add')
        .set('Authorization', `Bearer ${borrower.token}`)
        .send({ transactionId: badTx._id.toString(), rating: 5 });
      expect(r.status).toBe(409);
    }

    // Missing transaction -> 404
    const missingTxRes = await request(app)
      .post('/api/reviews/add')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({ transactionId: new mongoose.Types.ObjectId().toString(), rating: 5 });
    expect(missingTxRes.status).toBe(404);

    // Validation errors (400)
    for (const badPayload of [
      { transactionId: completedTx._id.toString(), rating: 0 },
      { transactionId: completedTx._id.toString(), rating: 6 },
      { transactionId: completedTx._id.toString(), rating: 3.5 },
      { transactionId: completedTx._id.toString(), rating: null },
      { transactionId: completedTx._id.toString(), rating: 5, comment: 12345 },
      { transactionId: completedTx._id.toString(), rating: 5, comment: 'x'.repeat(2001) },
    ]) {
      const badRes = await request(app)
        .post('/api/reviews/add')
        .set('Authorization', `Bearer ${borrower.token}`)
        .send(badPayload);
      expect(badRes.status).toBe(400);
    }

    // Invalid itemId on public GET -> 400; deleted item -> 404 on public GET (privacy consistency)
    // while completed transaction on DELETED item still allows submitting review (Spring parity),
    // and missing Item document rejects cleanly with 404.
    expect((await request(app).get('/api/reviews/item/not-valid')).status).toBe(400);
    await Item.updateOne({ _id: item1Id }, { $set: { status: ITEM_STATUS.DELETED } });
    expect((await request(app).get(`/api/reviews/item/${item1Id}`)).status).toBe(404);
    expect(
      (
        await request(app)
          .post('/api/reviews/add')
          .set('Authorization', `Bearer ${borrower.token}`)
          .send({ transactionId: completedTx._id.toString(), rating: 5, comment: 'Honest feedback' })
      ).status
    ).toBe(201);

    await Item.deleteOne({ _id: item1Id });
    expect(
      (
        await request(app)
          .post('/api/reviews/add')
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ transactionId: completedTx._id.toString(), rating: 4 })
      ).status
    ).toBe(404);
  });

  it('supports author-only deletion and admin deletion, handling concurrent deletes safely', async () => {
    const tx = await createTx({
      status: RENTAL_STATUS.CLOSED,
      reason: CANCELLATION_REASON.COMPLETED,
    });
    const rev1 = (
      await request(app)
        .post('/api/reviews/add')
        .set('Authorization', `Bearer ${borrower.token}`)
        .send({ transactionId: tx._id.toString(), rating: 5, comment: 'Great' })
    ).body.reviewId;

    const rev2 = (
      await request(app)
        .post('/api/reviews/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ transactionId: tx._id.toString(), rating: 5, comment: 'Good borrower' })
    ).body.reviewId;

    // Non-author cannot delete rev1 (403)
    expect(
      (
        await request(app)
          .delete(`/api/reviews/delete/${rev1}`)
          .set('Authorization', `Bearer ${thirdParty.token}`)
      ).status
    ).toBe(403);

    // Concurrent delete on rev1 -> one succeeds, one gets 404
    const barrier = createBarrier();
    const del1 = deleteReview(borrower.userId, rev1, {
      beforeDelete: async () => {
        barrier.notifyReached();
        await barrier.wait();
      },
    });
    await barrier.waitForReached();
    const del2 = await deleteReview(borrower.userId, rev1);
    expect(del2).toBeUndefined();
    barrier.release();
    await expect(del1).rejects.toMatchObject({ statusCode: 404 });

    // Customer cannot call admin delete -> 403; Admin deletes rev2 -> 204
    expect(
      (
        await request(app)
          .delete(`/admin/reviews/${rev2}`)
          .set('Authorization', `Bearer ${borrower.token}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/admin/reviews/${rev2}`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status
    ).toBe(204);
    expect(
      (
        await request(app)
          .delete(`/admin/reviews/${rev2}`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status
    ).toBe(404);
  });

  it('prevents concurrent duplicate review submissions via unique (reviewer, transaction) index', async () => {
    const tx = await createTx({
      status: RENTAL_STATUS.CLOSED,
      reason: CANCELLATION_REASON.COMPLETED,
    });

    const barrier = createBarrier();
    let armed = true;

    const p1 = submitReview(
      borrower.userId,
      { transactionId: tx._id.toString(), rating: 5, comment: 'First insert' },
      {
        beforeReviewInsert: async () => {
          if (armed) {
            armed = false;
            barrier.notifyReached();
            await barrier.wait();
          }
        },
      }
    );

    await barrier.waitForReached();
    const res2 = await submitReview(borrower.userId, {
      transactionId: tx._id.toString(),
      rating: 4,
      comment: 'Race insert',
    });
    barrier.release();

    expect(res2.rating).toBe(4);
    await expect(p1).rejects.toMatchObject({ statusCode: 409 });

    const count = await Review.countDocuments({ transaction: tx._id });
    expect(count).toBe(1);
  });
});
