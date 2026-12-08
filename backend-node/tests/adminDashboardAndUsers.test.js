import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Category } from '../src/models/Category.js';
import { ITEM_STATUS, Item } from '../src/models/Item.js';
import {
  CANCELLATION_REASON,
  PAYMENT_STATUS,
  RENTAL_STATUS,
  Transaction,
} from '../src/models/Transaction.js';
import {
  AADHAAR_STATUS,
  USER_ACCOUNT_STATUS,
  USER_ROLES,
  User,
} from '../src/models/User.js';
import { adminDeactivateUser } from '../src/services/adminService.js';
import { initiateRental } from '../src/services/transactionService.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase, TEST_ENV } from './setup/testDb.js';

function createBarrier() {
  let reachedResolve;
  let releaseResolve;
  const reachedPromise = new Promise((resolve) => {
    reachedResolve = resolve;
  });
  const releasePromise = new Promise((resolve) => {
    releaseResolve = resolve;
  });
  return {
    notifyReached: () => reachedResolve(),
    waitForReached: () => reachedPromise,
    release: () => releaseResolve(),
    wait: () => releasePromise,
  };
}

describe('Module 7: Admin Dashboard & User Management', () => {
  let app;
  let adminId;
  let adminToken;
  let secondAdminId;
  let customerToken;
  let customerId;
  let borrowerId;
  let borrowerToken;
  let categoryId;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp(TEST_ENV);
  });

  beforeEach(async () => {
    await clearTestDatabase();

    const adminHash = await bcrypt.hash('AdminPass@123', 10);
    const admin = await User.create({
      userFullName: 'Primary Admin',
      userPassword: adminHash,
      phoneNumber: '9111111111',
      userDob: '1990-01-01',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
      role: USER_ROLES.ADMIN,
      accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
    });
    adminId = admin._id.toString();
    adminToken = (
      await request(app).post('/admin/login').send({
        adminId: '9111111111',
        password: 'AdminPass@123',
      })
    ).body.token;

    const admin2 = await User.create({
      userFullName: 'Secondary Admin',
      userPassword: adminHash,
      phoneNumber: '9111111112',
      userDob: '1991-02-02',
      userCity: 'Bhopal',
      userState: 'MP',
      userPincode: '462001',
      role: USER_ROLES.ADMIN,
      accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
    });
    secondAdminId = admin2._id.toString();

    const cat = await Category.create({ categoryName: 'Tools', categoryImageUrl: '' });
    categoryId = cat._id.toString();

    const c1 = await request(app).post('/register').send({
      userFullName: 'Owner Customer',
      userPassword: 'Password@123',
      phoneNumber: '9876543210',
      userDob: '1996-05-10',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
    });
    customerId = c1.body.userId;
    customerToken = (
      await request(app).post('/login').send({
        phoneNumber: '9876543210',
        userPassword: 'Password@123',
      })
    ).body.token;
    await request(app)
      .post('/profile/verify-aadhaar')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ userAadhaar: '123456789012' });

    const c2 = await request(app).post('/register').send({
      userFullName: 'Borrower Customer',
      userPassword: 'Password@123',
      phoneNumber: '9876543211',
      userDob: '1997-08-15',
      userCity: 'Pune',
      userState: 'Maharashtra',
      userPincode: '411001',
    });
    borrowerId = c2.body.userId;
    borrowerToken = (
      await request(app).post('/login').send({
        phoneNumber: '9876543211',
        userPassword: 'Password@123',
      })
    ).body.token;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('enforces ROLE_ADMIN and returns platform totals on GET /admin/stats and masked users on GET /admin/users', async () => {
    expect((await request(app).get('/admin/stats')).status).toBe(401);
    expect(
      (await request(app).get('/admin/stats').set('Authorization', `Bearer ${customerToken}`))
        .status
    ).toBe(403);
    expect((await request(app).get('/admin/users')).status).toBe(401);
    expect(
      (await request(app).get('/admin/users').set('Authorization', `Bearer ${customerToken}`))
        .status
    ).toBe(403);

    const itemRes = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        itemName: 'Bosch Drill',
        itemDescription: 'Cordless',
        categorySet: [categoryId],
        itemQuantity: 2,
        pricePerDay: 300,
        securityDeposit: 1000,
      });

    await Transaction.create({
      paymentStatus: PAYMENT_STATUS.UNPAID,
      rentalStatus: RENTAL_STATUS.CLOSED,
      cancellationReason: CANCELLATION_REASON.BORROWER_CANCELLED,
      item: itemRes.body.itemId,
      borrower: borrowerId,
      owner: customerId,
      rentTime: '2026-12-10T10:00:00',
      rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
      returnTime: '2026-12-11T10:00:00',
      returnTimeMs: Date.UTC(2026, 11, 11, 10, 0, 0),
      transactionTime: '2026-12-06T12:00:00',
      transactionTimeMs: Date.UTC(2026, 11, 6, 12, 0, 0),
      totalCostPaise: 30000,
      securityDepositSnapshotPaise: 100000,
      quantity: 1,
    });

    const statsRes = await request(app)
      .get('/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body).toEqual({
      totalUsers: 4, // 2 admins + 2 customers
      totalItems: 1,
      totalTransactions: 1,
    });

    const usersRes = await request(app)
      .get('/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body).toHaveLength(4);

    const rawJson = JSON.stringify(usersRes.body);
    expect(rawJson).not.toContain('123456789012');
    expect(rawJson).not.toContain('userPassword');

    const ownerDto = usersRes.body.find((u) => u.userId === customerId);
    expect(ownerDto).toMatchObject({
      userId: customerId,
      userFullName: 'Owner Customer',
      userAadhaar: 'XXXXXXXX9012',
      userDob: '1996-05-10',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
      phoneNumber: '9876543210',
      verificationStatus: 'VERIFIED',
      accountStatus: 'ACTIVE',
    });
  });

  it('validates authorization, self/admin protection, pending cleanup, and active/returned blocking on DELETE /admin/users/:userId', async () => {
    expect(
      (
        await request(app)
          .delete(`/admin/users/${customerId}`)
          .set('Authorization', `Bearer ${customerToken}`)
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete('/admin/users/bad-id')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .delete(`/admin/users/${new mongoose.Types.ObjectId().toString()}`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status
    ).toBe(404);

    // Self-deactivation and fellow-admin deactivation blocked
    const selfRes = await request(app)
      .delete(`/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(selfRes.status).toBe(409);

    const otherAdminRes = await request(app)
      .delete(`/admin/users/${secondAdminId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(otherAdminRes.status).toBe(409);

    // Blocking RETURNED rental blocks admin deactivation cleanly
    const itemRes = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        itemName: 'Hammer',
        categorySet: [categoryId],
        itemQuantity: 1,
        pricePerDay: 200,
        securityDeposit: 500,
      });
    const itemId = itemRes.body.itemId;

    await Item.updateOne(
      { _id: itemId },
      { $set: { itemQuantity: 0, outstandingQuantity: 1, status: ITEM_STATUS.NOTAVAILABLE } }
    );
    const blockingTx = await Transaction.create({
      paymentStatus: PAYMENT_STATUS.PAID,
      rentalStatus: RENTAL_STATUS.RETURNED,
      cancellationReason: CANCELLATION_REASON.NONE,
      item: itemId,
      borrower: borrowerId,
      owner: customerId,
      rentTime: '2026-12-10T10:00:00',
      rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
      returnTime: '2026-12-11T10:00:00',
      returnTimeMs: Date.UTC(2026, 11, 11, 10, 0, 0),
      transactionTime: '2026-12-06T12:00:00',
      transactionTimeMs: Date.UTC(2026, 11, 6, 12, 0, 0),
      totalCostPaise: 20000,
      securityDepositSnapshotPaise: 50000,
      quantity: 1,
    });

    const blockedOwner = await request(app)
      .delete(`/admin/users/${customerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blockedOwner.status).toBe(409);
    expect((await User.findById(customerId)).accountStatus).toBe(USER_ACCOUNT_STATUS.ACTIVE);
    expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.NOTAVAILABLE);

    // Close the blocking tx and move to a PENDING_APPROVAL tx
    await Transaction.updateOne(
      { _id: blockingTx._id },
      {
        $set: {
          rentalStatus: RENTAL_STATUS.CLOSED,
          cancellationReason: CANCELLATION_REASON.COMPLETED,
        },
      }
    );
    await Item.updateOne(
      { _id: itemId },
      { $set: { itemQuantity: 1, outstandingQuantity: 0, status: ITEM_STATUS.AVAILABLE } }
    );

    const pendingTx = await Transaction.create({
      paymentStatus: PAYMENT_STATUS.UNPAID,
      rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
      cancellationReason: CANCELLATION_REASON.NONE,
      item: itemId,
      borrower: borrowerId,
      owner: customerId,
      rentTime: '2026-12-12T10:00:00',
      rentTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
      returnTime: '2026-12-13T10:00:00',
      returnTimeMs: Date.UTC(2026, 11, 13, 10, 0, 0),
      transactionTime: '2026-12-06T12:15:00',
      transactionTimeMs: Date.UTC(2026, 11, 6, 12, 15, 0),
      totalCostPaise: 20000,
      securityDepositSnapshotPaise: 50000,
      quantity: 1,
    });

    const delOk = await request(app)
      .delete(`/admin/users/${customerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delOk.status).toBe(204);

    expect((await User.findById(customerId)).accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);
    expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.DELETED);
    const dbPending = await Transaction.findById(pendingTx._id);
    expect(dbPending.rentalStatus).toBe(RENTAL_STATUS.REJECTED);
    expect(dbPending.cancellationReason).toBe(CANCELLATION_REASON.ACCOUNT_DEACTIVATED);

    // Users list reflects DELETED after refresh and deactivated token is blocked
    const usersAfter = await request(app)
      .get('/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersAfter.body.find((u) => u.userId === customerId).accountStatus).toBe('DELETED');

    const blockedJwt = await request(app)
      .get('/profile')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(blockedJwt.status).toBe(403);

    // Repeating deactivation -> 409
    const repeatDel = await request(app)
      .delete(`/admin/users/${customerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(repeatDel.status).toBe(409);
  });

  it('serializes adminDeactivateUser and initiateRental deterministically in both commit orderings', async () => {
    await User.updateOne(
      { _id: borrowerId },
      { $set: { verificationStatus: AADHAAR_STATUS.VERIFIED, userAadhaar: '222233334444' } }
    );

    const itemRes = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        itemName: 'Studio Mic',
        categorySet: [categoryId],
        itemQuantity: 1,
        pricePerDay: 400,
        securityDeposit: 1000,
      });
    const itemId = itemRes.body.itemId;

    // Ordering A: initiateRental commits first -> adminDeactivateUser rejects the pending tx & deactivates owner
    const barrierA = createBarrier();
    let armedA = true;
    const deactivatePromiseA = adminDeactivateUser(adminId, customerId, {
      beforeFirstCoordinationWrite: async () => {
        if (armedA) {
          armedA = false;
          barrierA.notifyReached();
          await barrierA.wait();
        }
      },
    });

    await barrierA.waitForReached();
    const rentalA = await initiateRental(
      borrowerId,
      {
        itemId,
        quantity: 1,
        rentTime: '2026-12-20T10:00:00',
        rentTimeMs: Date.UTC(2026, 11, 20, 10, 0, 0),
        returnTime: '2026-12-21T10:00:00',
        returnTimeMs: Date.UTC(2026, 11, 21, 10, 0, 0),
      },
      TEST_ENV
    );
    barrierA.release();
    await deactivatePromiseA;

    expect((await User.findById(customerId)).accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);
    expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.DELETED);
    const txA = await Transaction.findById(rentalA.transactionId);
    expect(txA.rentalStatus).toBe(RENTAL_STATUS.REJECTED);
    expect(txA.cancellationReason).toBe(CANCELLATION_REASON.ACCOUNT_DEACTIVATED);

    // Ordering B: create fresh active owner/item, adminDeactivateUser commits first -> initiateRental fails cleanly
    await User.updateOne(
      { _id: customerId },
      { $set: { accountStatus: USER_ACCOUNT_STATUS.ACTIVE } }
    );
    const item2Res = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        itemName: 'Camera Gimbal',
        categorySet: [categoryId],
        itemQuantity: 1,
        pricePerDay: 700,
        securityDeposit: 2000,
      });
    const item2Id = item2Res.body.itemId;

    const barrierB = createBarrier();
    let armedB = true;
    const rentalPromiseB = initiateRental(
      borrowerId,
      {
        itemId: item2Id,
        quantity: 1,
        rentTime: '2026-12-22T10:00:00',
        rentTimeMs: Date.UTC(2026, 11, 22, 10, 0, 0),
        returnTime: '2026-12-23T10:00:00',
        returnTimeMs: Date.UTC(2026, 11, 23, 10, 0, 0),
      },
      TEST_ENV,
      {
        beforeFirstCoordinationWrite: async () => {
          if (armedB) {
            armedB = false;
            barrierB.notifyReached();
            await barrierB.wait();
          }
        },
      }
    );

    await barrierB.waitForReached();
    await adminDeactivateUser(adminId, customerId);
    barrierB.release();

    await expect(rentalPromiseB).rejects.toMatchObject({ statusCode: 409 });
    expect(await Transaction.countDocuments({ item: item2Id })).toBe(0);
    expect((await User.findById(customerId)).accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);
  });
});
