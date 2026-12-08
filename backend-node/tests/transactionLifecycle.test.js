import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ITEM_STATUS, Item, MAX_ITEM_QUANTITY } from '../src/models/Item.js';
import {
  CANCELLATION_REASON,
  PAYMENT_STATUS,
  RENTAL_STATUS,
  Transaction,
} from '../src/models/Transaction.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import {
  approveRental,
  cancelMyRequest,
  cancelUnpaidRental,
  confirmPayment,
  finalizeReturn,
  returnRental,
} from '../src/services/transactionService.js';
import { getNowLocalDateTime } from '../src/utils/dateTime.js';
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

async function assertInventoryInvariants(itemId) {
  const item = await Item.findById(itemId);
  expect(item).not.toBeNull();
  expect(item.itemQuantity).toBeGreaterThanOrEqual(0);
  expect(item.outstandingQuantity).toBeGreaterThanOrEqual(0);
  expect(item.itemQuantity + item.outstandingQuantity).toBeLessThanOrEqual(MAX_ITEM_QUANTITY);

  const activeTxs = await Transaction.find({
    item: itemId,
    rentalStatus: {
      $in: [RENTAL_STATUS.APPROVED, RENTAL_STATUS.ACTIVE, RENTAL_STATUS.RETURNED],
    },
  });
  const sumOutstanding = activeTxs.reduce((acc, tx) => acc + tx.quantity, 0);
  expect(item.outstandingQuantity).toBe(sumOutstanding);
}

describe('Module 5 Stage 2: Full Lifecycle, Cancellation, Return, Finalize & Concurrency', () => {
  let app;
  let owner;
  let borrower;
  let thirdParty;
  let itemId;

  function futureRange(offsetHoursStart = 24, durationHours = 48) {
    const startWall = getNowLocalDateTime(
      TEST_ENV.appTimezone,
      Date.now() + offsetHoursStart * 3_600_000
    );
    const endDate = new Date(startWall.ms + durationHours * 3_600_000);
    const pad = (n) => String(n).padStart(2, '0');
    return {
      rentTime: startWall.str,
      returnTime:
        `${endDate.getUTCFullYear()}-${pad(endDate.getUTCMonth() + 1)}-${pad(endDate.getUTCDate())}` +
        `T${pad(endDate.getUTCHours())}:${pad(endDate.getUTCMinutes())}:${pad(endDate.getUTCSeconds())}`,
    };
  }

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
    return { userId: profile.body.userId, token: login.body.token };
  }

  async function createPendingRental(qty = 1, caller = borrower) {
    const { rentTime, returnTime } = futureRange(24, 48);
    const res = await request(app)
      .post('/api/transactions/rent')
      .set('Authorization', `Bearer ${caller.token}`)
      .send({ itemId, rentTime, returnTime, quantity: qty });
    expect(res.status).toBe(201);
    return res.body.transactionId;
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
    const adminToken = (
      await request(app).post('/admin/login').send({
        adminId: admin._id.toString(),
        password: 'AdminPass@123',
      })
    ).body.token;
    const catRes = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Gear', categoryImageUrl: '' });

    owner = await createCustomer({
      fullName: 'Owner',
      phoneNumber: '9876543210',
      aadhaar: '111122223333',
    });
    borrower = await createCustomer({
      fullName: 'Borrower',
      phoneNumber: '9876543211',
      aadhaar: '444455556666',
    });
    thirdParty = await createCustomer({
      fullName: 'Other User',
      phoneNumber: '9876543212',
      aadhaar: '777788889999',
    });

    const addItemRes = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        itemName: 'Camping Tent',
        itemDescription: '4-person',
        imageURl: 'https://res.cloudinary.com/demo/image/upload/tent.jpg',
        categorySet: [catRes.body.categoryId],
        itemQuantity: 2,
        pricePerDay: 400,
        securityDeposit: 1500,
      });
    itemId = addItemRes.body.itemId;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe('Happy Path Lifecycle & Transitions (Reject, Pay, Activate, Return, Finalize Safe & Damaged)', () => {
    it('completes full normal lifecycle: PENDING_APPROVAL -> APPROVED -> PAID -> ACTIVE -> RETURNED -> CLOSED (safe)', async () => {
      const txId = await createPendingRental(2);

      // Cannot pay, activate, return, finalize before approval
      expect(
        (await request(app).patch(`/api/transactions/${txId}/pay`).set('Authorization', `Bearer ${borrower.token}`)).status
      ).toBe(409);
      expect(
        (await request(app).patch(`/api/transactions/${txId}/activate`).set('Authorization', `Bearer ${borrower.token}`)).status
      ).toBe(409);

      // Approve (itemQuantity: 2 -> 0, status -> NOTAVAILABLE)
      const approveRes = await request(app)
        .patch(`/api/transactions/${txId}/approve`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.rentalStatus).toBe('APPROVED');
      await assertInventoryInvariants(itemId);

      // Cannot activate before payment
      expect(
        (await request(app).patch(`/api/transactions/${txId}/activate`).set('Authorization', `Bearer ${borrower.token}`)).status
      ).toBe(409);

      // Only borrower can pay; non-borrower gets 403
      expect(
        (await request(app).patch(`/api/transactions/${txId}/pay`).set('Authorization', `Bearer ${owner.token}`)).status
      ).toBe(403);
      const payRes = await request(app)
        .patch(`/api/transactions/${txId}/pay`)
        .set('Authorization', `Bearer ${borrower.token}`);
      expect(payRes.status).toBe(200);
      expect(payRes.body.paymentStatus).toBe('PAID');

      // Duplicate payment rejected (409)
      expect(
        (await request(app).patch(`/api/transactions/${txId}/pay`).set('Authorization', `Bearer ${borrower.token}`)).status
      ).toBe(409);

      // Cancellation blocked after payment for both owner and borrower
      expect(
        (await request(app).patch(`/api/transactions/${txId}/cancel`).set('Authorization', `Bearer ${owner.token}`)).status
      ).toBe(409);
      expect(
        (await request(app).patch(`/api/transactions/${txId}/cancel-borrower`).set('Authorization', `Bearer ${borrower.token}`)).status
      ).toBe(409);

      // Only borrower can activate; repeated activate rejected
      expect(
        (await request(app).patch(`/api/transactions/${txId}/activate`).set('Authorization', `Bearer ${owner.token}`)).status
      ).toBe(403);
      const actRes = await request(app)
        .patch(`/api/transactions/${txId}/activate`)
        .set('Authorization', `Bearer ${borrower.token}`);
      expect(actRes.status).toBe(200);
      expect(actRes.body.rentalStatus).toBe('ACTIVE');
      expect(
        (await request(app).patch(`/api/transactions/${txId}/activate`).set('Authorization', `Bearer ${borrower.token}`)).status
      ).toBe(409);

      // Cannot finalize before return
      expect(
        (await request(app).patch(`/api/transactions/${txId}/finalize`).set('Authorization', `Bearer ${owner.token}`)).status
      ).toBe(409);

      // Only owner can mark returned
      expect(
        (await request(app).patch(`/api/transactions/${txId}/return`).set('Authorization', `Bearer ${borrower.token}`)).status
      ).toBe(403);
      const retRes = await request(app)
        .patch(`/api/transactions/${txId}/return`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(retRes.status).toBe(200);
      expect(retRes.body.rentalStatus).toBe('RETURNED');

      // Invalid isDamaged query returns 400
      expect(
        (
          await request(app)
            .patch(`/api/transactions/${txId}/finalize?isDamaged=invalid`)
            .set('Authorization', `Bearer ${owner.token}`)
        ).status
      ).toBe(400);

      // Owner finalizes safe return -> restocks itemQuantity to 2, status back to AVAILABLE
      const finRes = await request(app)
        .patch(`/api/transactions/${txId}/finalize?isDamaged=false`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(finRes.status).toBe(200);
      expect(finRes.body).toMatchObject({
        rentalStatus: 'CLOSED',
        cancellationReason: CANCELLATION_REASON.COMPLETED,
        isDamaged: false,
        damagedQuantity: 0,
      });

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(2);
      expect(dbItem.outstandingQuantity).toBe(0);
      expect(dbItem.status).toBe(ITEM_STATUS.AVAILABLE);
      await assertInventoryInvariants(itemId);

      // Duplicate finalize blocked (409) without double restock
      expect(
        (await request(app).patch(`/api/transactions/${txId}/finalize`).set('Authorization', `Bearer ${owner.token}`)).status
      ).toBe(409);
      expect((await Item.findById(itemId)).itemQuantity).toBe(2);
    });

    it('records isDamaged=true and damagedQuantity without restocking damaged units into available inventory', async () => {
      const txId = await createPendingRental(2);
      await approveRental(owner.userId, txId);
      await confirmPayment(borrower.userId, txId);
      await request(app)
        .patch(`/api/transactions/${txId}/activate`)
        .set('Authorization', `Bearer ${borrower.token}`);
      await returnRental(owner.userId, txId);

      const dmgRes = await request(app)
        .patch(`/api/transactions/${txId}/finalize?isDamaged=true`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(dmgRes.status).toBe(200);
      expect(dmgRes.body).toMatchObject({
        rentalStatus: 'CLOSED',
        cancellationReason: CANCELLATION_REASON.COMPLETED,
        isDamaged: true,
        damagedQuantity: 2,
      });

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(0);
      expect(dbItem.outstandingQuantity).toBe(0);
      expect(dbItem.status).toBe(ITEM_STATUS.NOTAVAILABLE);
      await assertInventoryInvariants(itemId);
    });

    it('rejects missing/DELETED items and >10000 overflow during finalizeReturn via safe rollback', async () => {
      const txId = await createPendingRental(1);
      await approveRental(owner.userId, txId);
      await confirmPayment(borrower.userId, txId);
      await request(app)
        .patch(`/api/transactions/${txId}/activate`)
        .set('Authorization', `Bearer ${borrower.token}`);
      await returnRental(owner.userId, txId);

      // Simulate item DELETED out-of-band -> finalize must roll back with 409
      await Item.updateOne({ _id: itemId }, { $set: { status: ITEM_STATUS.DELETED } });
      await expect(finalizeReturn(owner.userId, txId, false)).rejects.toMatchObject({ statusCode: 409 });
      expect((await Transaction.findById(txId)).rentalStatus).toBe(RENTAL_STATUS.RETURNED);

      // Restore item, then test 10000 inventory cap
      await Item.updateOne(
        { _id: itemId },
        { $set: { status: ITEM_STATUS.AVAILABLE, itemQuantity: MAX_ITEM_QUANTITY, outstandingQuantity: 1 } }
      );
      await expect(finalizeReturn(owner.userId, txId, false)).rejects.toMatchObject({ statusCode: 409 });
      expect((await Transaction.findById(txId)).rentalStatus).toBe(RENTAL_STATUS.RETURNED);
    });

    it('supports owner rejection and pending/approved-unpaid cancellations without double restock', async () => {
      // 1. Owner rejects pending request (no inventory change)
      const txReject = await createPendingRental(1);
      expect(
        (await request(app).patch(`/api/transactions/${txReject}/reject`).set('Authorization', `Bearer ${thirdParty.token}`)).status
      ).toBe(403);
      const rejRes = await request(app)
        .patch(`/api/transactions/${txReject}/reject`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(rejRes.status).toBe(200);
      expect(rejRes.body.rentalStatus).toBe('REJECTED');
      expect((await Item.findById(itemId)).itemQuantity).toBe(2);

      // 2. Borrower cancels pending request -> CLOSED without modifying inventory
      const txPendingCancel = await createPendingRental(1);
      const pendCancelRes = await request(app)
        .patch(`/api/transactions/${txPendingCancel}/cancel-borrower`)
        .set('Authorization', `Bearer ${borrower.token}`);
      expect(pendCancelRes.status).toBe(200);
      expect(pendCancelRes.body.rentalStatus).toBe('CLOSED');
      expect((await Item.findById(itemId)).itemQuantity).toBe(2);

      // 3. Owner cancels approved-unpaid rental -> restores inventory to 2 & AVAILABLE
      const txOwnerCancel = await createPendingRental(2);
      await approveRental(owner.userId, txOwnerCancel);
      expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.NOTAVAILABLE);

      const ownerCancelRes = await request(app)
        .patch(`/api/transactions/${txOwnerCancel}/cancel`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(ownerCancelRes.status).toBe(200);
      expect(ownerCancelRes.body.rentalStatus).toBe('REJECTED');
      expect(ownerCancelRes.body.cancellationReason).toBe(CANCELLATION_REASON.OWNER_CANCELLED_UNPAID);
      expect((await Item.findById(itemId)).itemQuantity).toBe(2);
      expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.AVAILABLE);
      await assertInventoryInvariants(itemId);

      // Duplicate cancel rejected without double restock
      expect(
        (await request(app).patch(`/api/transactions/${txOwnerCancel}/cancel`).set('Authorization', `Bearer ${owner.token}`)).status
      ).toBe(409);
      expect((await Item.findById(itemId)).itemQuantity).toBe(2);

      // 4. Borrower cancels approved-unpaid rental -> CLOSED & restores inventory
      const txBorrowerCancel = await createPendingRental(1);
      await approveRental(owner.userId, txBorrowerCancel);
      const bCancelRes = await request(app)
        .patch(`/api/transactions/${txBorrowerCancel}/cancel-borrower`)
        .set('Authorization', `Bearer ${borrower.token}`);
      expect(bCancelRes.status).toBe(200);
      expect(bCancelRes.body.rentalStatus).toBe('CLOSED');
      expect(bCancelRes.body.cancellationReason).toBe(CANCELLATION_REASON.BORROWER_CANCELLED);
      expect((await Item.findById(itemId)).itemQuantity).toBe(2);
      await assertInventoryInvariants(itemId);
    });
  });

  describe('Deterministic Lifecycle Concurrency Barriers', () => {
    it('prevents double restocking when owner cancellation races borrower cancellation', async () => {
      const txId = await createPendingRental(2);
      await approveRental(owner.userId, txId);

      const barrier = createBarrier();
      let armed = true;

      const ownerPromise = cancelUnpaidRental(owner.userId, txId, {
        beforeFirstCoordinationWrite: async () => {
          if (armed) {
            armed = false;
            barrier.notifyReached();
            await barrier.wait();
          }
        },
      });

      await barrier.waitForReached();
      const borrowerRes = await cancelMyRequest(borrower.userId, txId);
      barrier.release();

      expect(borrowerRes.rentalStatus).toBe(RENTAL_STATUS.CLOSED);
      await expect(ownerPromise).rejects.toMatchObject({ statusCode: 409 });

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(2);
      expect(dbItem.outstandingQuantity).toBe(0);
      await assertInventoryInvariants(itemId);
    });

    it('serializes payment vs unpaid cancellation in both commit orderings', async () => {
      // Ordering 1: payment commits first -> cancelUnpaidRental rolls back Item restock and throws 409
      const tx1 = await createPendingRental(1);
      await approveRental(owner.userId, tx1);

      const barrier1 = createBarrier();
      let armed1 = true;

      const cancelPromise1 = cancelUnpaidRental(owner.userId, tx1, {
        beforeTransactionWrite: async () => {
          if (armed1) {
            armed1 = false;
            barrier1.notifyReached();
            await barrier1.wait();
          }
        },
      });

      await barrier1.waitForReached();
      const paid1 = await confirmPayment(borrower.userId, tx1);
      barrier1.release();

      expect(paid1.paymentStatus).toBe(PAYMENT_STATUS.PAID);
      await expect(cancelPromise1).rejects.toMatchObject({ statusCode: 409 });
      expect((await Item.findById(itemId)).itemQuantity).toBe(1);
      expect((await Item.findById(itemId)).outstandingQuantity).toBe(1);
      await assertInventoryInvariants(itemId);

      // Ordering 2: owner cancel commits first -> payment fails with 409 (use thirdParty so tx1 APPROVED duplicate index doesn't block)
      const tx2 = await createPendingRental(1, thirdParty);
      await approveRental(owner.userId, tx2);

      const barrier2 = createBarrier();
      let armed2 = true;
      const payPromise2 = confirmPayment(thirdParty.userId, tx2, {
        beforeFirstCoordinationWrite: async () => {
          if (armed2) {
            armed2 = false;
            barrier2.notifyReached();
            await barrier2.wait();
          }
        },
      });
      await barrier2.waitForReached();
      await cancelUnpaidRental(owner.userId, tx2);
      barrier2.release();

      await expect(payPromise2).rejects.toMatchObject({ statusCode: 409 });
      await assertInventoryInvariants(itemId);
    });

    it('serializes return vs finalization and prevents duplicate finalization double-restocking', async () => {
      const txId = await createPendingRental(2);
      await approveRental(owner.userId, txId);
      await confirmPayment(borrower.userId, txId);
      await request(app)
        .patch(`/api/transactions/${txId}/activate`)
        .set('Authorization', `Bearer ${borrower.token}`);

      // Return vs premature concurrent finalize -> finalize commits wait / rejects 409 if started before ACTIVE->RETURNED
      const retBarrier = createBarrier();
      let armedRet = true;
      const finEarly = finalizeReturn(owner.userId, txId, false, {
        beforeFirstCoordinationWrite: async () => {
          if (armedRet) {
            armedRet = false;
            retBarrier.notifyReached();
            await retBarrier.wait();
          }
        },
      });
      await retBarrier.waitForReached();
      const returned = await returnRental(owner.userId, txId);
      retBarrier.release();

      // Notice: once returned commits BEFORE finEarly runs its snapshot read inside withTransaction,
      // finEarly sees RETURNED and finalizes cleanly once!
      expect(returned.rentalStatus).toBe(RENTAL_STATUS.RETURNED);
      const finalized = await finEarly;
      expect(finalized.rentalStatus).toBe(RENTAL_STATUS.CLOSED);
      expect((await Item.findById(itemId)).itemQuantity).toBe(2);
      await assertInventoryInvariants(itemId);

      // Concurrent duplicate finalization on a fresh returned rental -> only one succeeds, no double restock
      const tx2 = await createPendingRental(2);
      await approveRental(owner.userId, tx2);
      await confirmPayment(borrower.userId, tx2);
      await request(app)
        .patch(`/api/transactions/${tx2}/activate`)
        .set('Authorization', `Bearer ${borrower.token}`);
      await returnRental(owner.userId, tx2);

      const dupBarrier = createBarrier();
      let armedDup = true;
      const fin1 = finalizeReturn(owner.userId, tx2, false, {
        beforeFirstCoordinationWrite: async () => {
          if (armedDup) {
            armedDup = false;
            dupBarrier.notifyReached();
            await dupBarrier.wait();
          }
        },
      });
      await dupBarrier.waitForReached();
      const fin2 = await finalizeReturn(owner.userId, tx2, false);
      dupBarrier.release();

      expect(fin2.rentalStatus).toBe(RENTAL_STATUS.CLOSED);
      await expect(fin1).rejects.toMatchObject({ statusCode: 409 });

      const finalItem = await Item.findById(itemId);
      expect(finalItem.itemQuantity).toBe(2);
      expect(finalItem.outstandingQuantity).toBe(0);
      await assertInventoryInvariants(itemId);
    });

    it('restores inventory correctly if cancelMyRequest retries after concurrent approveRental commits first', async () => {
      const txId = await createPendingRental(2);

      const barrier = createBarrier();
      let armed = true;

      // Borrower cancel pauses AFTER reading PENDING_APPROVAL and before Transaction write,
      // then concurrent approveRental commits APPROVED and deducts inventory, forcing retry!
      const cancelPromise = cancelMyRequest(borrower.userId, txId, {
        beforeTransactionWrite: async () => {
          if (armed) {
            armed = false;
            barrier.notifyReached();
            await barrier.wait();
          }
        },
      });

      await barrier.waitForReached();
      await approveRental(owner.userId, txId);
      barrier.release();

      // Guarded rentalStatus: txSnapshot.rentalStatus fails PENDING_APPROVAL guard or hits WriteConflict,
      // retries cleanly, sees APPROVED, and restores all 2 units!
      const canceled = await cancelPromise;
      expect(canceled.rentalStatus).toBe(RENTAL_STATUS.CLOSED);
      expect(canceled.cancellationReason).toBe(CANCELLATION_REASON.BORROWER_CANCELLED);

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(2);
      expect(dbItem.outstandingQuantity).toBe(0);
      expect(dbItem.status).toBe(ITEM_STATUS.AVAILABLE);
      await assertInventoryInvariants(itemId);
    });
  });
});
