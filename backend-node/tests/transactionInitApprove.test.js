import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ITEM_STATUS, Item, MAX_ITEM_QUANTITY } from '../src/models/Item.js';
import {
  MAX_TOTAL_COST_PAISE,
  PAYMENT_STATUS,
  RENTAL_STATUS,
  Transaction,
} from '../src/models/Transaction.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { deleteItem } from '../src/services/itemService.js';
import { approveRental, initiateRental } from '../src/services/transactionService.js';
import { deactivateUserAccount } from '../src/services/userService.js';
import { MS_PER_DAY, getNowLocalDateTime, parseLocalDateTime } from '../src/utils/dateTime.js';
import { calculateRentalCostPaise } from '../src/utils/money.js';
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

describe('Module 5 Stage 1: Rental Initiation, Billing & Approval', () => {
  let app;
  let owner;
  let borrower1;
  let borrower2;
  let adminToken;
  let itemId;

  function futureRange(offsetHoursStart = 24, durationHours = 48) {
    const startWall = getNowLocalDateTime(
      TEST_ENV.appTimezone,
      Date.now() + offsetHoursStart * 3_600_000
    );
    const endMs = startWall.ms + durationHours * 3_600_000;
    const endDate = new Date(endMs);
    const pad = (n) => String(n).padStart(2, '0');
    const returnTime =
      `${endDate.getUTCFullYear()}-${pad(endDate.getUTCMonth() + 1)}-${pad(endDate.getUTCDate())}` +
      `T${pad(endDate.getUTCHours())}:${pad(endDate.getUTCMinutes())}:${pad(endDate.getUTCSeconds())}`;
    return { rentTime: startWall.str, returnTime };
  }

  async function createCustomer({ fullName, phoneNumber, aadhaar = null }) {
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
    const userId = profile.body.userId;

    if (aadhaar) {
      await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${login.body.token}`)
        .send({ userAadhaar: aadhaar });
    }

    return { userId, token: login.body.token };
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

    const catRes = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Cameras', categoryImageUrl: '' });

    owner = await createCustomer({
      fullName: 'Aarav Owner',
      phoneNumber: '9876543210',
      aadhaar: '111122223333',
    });
    borrower1 = await createCustomer({
      fullName: 'Priya Borrower1',
      phoneNumber: '9876543211',
      aadhaar: '444455556666',
    });
    borrower2 = await createCustomer({
      fullName: 'Rohan Borrower2',
      phoneNumber: '9876543212',
      aadhaar: '777788889999',
    });

    const addItemRes = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        itemName: 'Sony FX3 Camera',
        itemDescription: 'Cinema Line',
        imageURl: 'https://res.cloudinary.com/demo/image/upload/fx3.jpg',
        categorySet: [catRes.body.categoryId],
        itemQuantity: 2,
        pricePerDay: 500,
        securityDeposit: 2000,
      });
    itemId = addItemRes.body.itemId;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe('LocalDateTime Parsing & Floor Billing Boundaries', () => {
    it('enforces floor(duration / 24h) with minimum 1 day and exact BigInt boundaries', () => {
      // 23h 59m -> 1 day
      expect(
        calculateRentalCostPaise({
          pricePerDayPaise: 50000,
          durationMs: 23 * 3_600_000 + 59 * 60_000,
          quantity: 1,
        })
      ).toEqual({ days: 1, totalCostPaise: 50000 });

      // 24h 00m -> 1 day
      expect(
        calculateRentalCostPaise({
          pricePerDayPaise: 50000,
          durationMs: MS_PER_DAY,
          quantity: 1,
        })
      ).toEqual({ days: 1, totalCostPaise: 50000 });

      // 47h 59m -> 1 day
      expect(
        calculateRentalCostPaise({
          pricePerDayPaise: 50000,
          durationMs: 47 * 3_600_000 + 59 * 60_000,
          quantity: 1,
        })
      ).toEqual({ days: 1, totalCostPaise: 50000 });

      // 48h 00m -> 2 days & multi-quantity
      expect(
        calculateRentalCostPaise({
          pricePerDayPaise: 50000,
          durationMs: 2 * MS_PER_DAY,
          quantity: 3,
        })
      ).toEqual({ days: 2, totalCostPaise: 300000 });

      // Minimum permitted cost: ₹1/day * 1 day * 1 qty = 100 paise
      expect(
        calculateRentalCostPaise({
          pricePerDayPaise: 100,
          durationMs: 60_000,
          quantity: 1,
        })
      ).toEqual({ days: 1, totalCostPaise: 100 });

      // Maximum permitted cost: exactly MAX_TOTAL_COST_PAISE passes, +10000 fails
      expect(
        calculateRentalCostPaise({
          pricePerDayPaise: 100_000_000,
          durationMs: 100 * MS_PER_DAY,
          quantity: 100,
          maxTotalCostPaise: MAX_TOTAL_COST_PAISE,
        })
      ).toEqual({ days: 100, totalCostPaise: MAX_TOTAL_COST_PAISE });

      expect(() =>
        calculateRentalCostPaise({
          pricePerDayPaise: 100_000_000,
          durationMs: 101 * MS_PER_DAY,
          quantity: 100,
          maxTotalCostPaise: MAX_TOTAL_COST_PAISE,
        })
      ).toThrow();
    });

    it('preserves timezone-free LocalDateTime strings and rejects offsets/invalid calendar dates', () => {
      const noSec = parseLocalDateTime('2026-12-20T09:30');
      expect(noSec).toMatchObject({ valid: true, value: '2026-12-20T09:30:00' });

      expect(parseLocalDateTime('2026-12-20T09:30:00Z').valid).toBe(false);
      expect(parseLocalDateTime('2026-12-20T09:30:00+05:30').valid).toBe(false);
      expect(parseLocalDateTime('2026-02-29T10:00:00').valid).toBe(false);
      expect(parseLocalDateTime('2028-02-29T10:00:00').valid).toBe(true);
    });
  });

  describe('POST /api/transactions/rent & Query Contracts', () => {
    it('creates PENDING_APPROVAL request without deducting inventory and ignores client totalCost', async () => {
      const { rentTime, returnTime } = futureRange(24, 48); // 2 days -> 2 * 500 * 2 = 2000

      const res = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({
          itemId,
          rentTime: rentTime.slice(0, 16), // exact React <input type="datetime-local"> payload + :ss omitted
          returnTime,
          quantity: 2,
          totalCost: 1, // tampered amount must be ignored
        });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        transactionId: expect.any(String),
        paymentStatus: 'UNPAID',
        rentalStatus: 'PENDING_APPROVAL',
        itemId,
        itemName: 'Sony FX3 Camera',
        borrowerId: borrower1.userId,
        rentTime: `${rentTime.slice(0, 16)}:00`,
        returnTime,
        totalCost: 2000,
        securityDepositSnapshot: 2000,
        quantity: 2,
      });

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(2);
      expect(dbItem.outstandingQuantity).toBe(0);
      await assertInventoryInvariants(itemId);

      // Verify history, owner-requests, and admin/transactions RBAC
      const hist = await request(app)
        .get('/api/transactions/history')
        .set('Authorization', `Bearer ${borrower1.token}`);
      expect(hist.status).toBe(200);
      expect(hist.body).toHaveLength(1);

      const reqs = await request(app)
        .get('/api/transactions/owner-requests')
        .set('Authorization', `Bearer ${owner.token}`);
      expect(reqs.status).toBe(200);
      expect(reqs.body).toHaveLength(1);

      const userDeniedAdmin = await request(app)
        .get('/admin/transactions')
        .set('Authorization', `Bearer ${borrower1.token}`);
      expect(userDeniedAdmin.status).toBe(403);

      const adminList = await request(app)
        .get('/admin/transactions')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminList.status).toBe(200);
      expect(adminList.body).toHaveLength(1);
    });

    it('rejects unverified Aadhaar, deactivated borrower, self-rental, DELETED/NOTAVAILABLE items, deactivated owner, insufficient qty, invalid dates, and duplicates', async () => {
      const { rentTime, returnTime } = futureRange(24, 24);

      // Unverified borrower
      const unverified = await createCustomer({
        fullName: 'Unverified',
        phoneNumber: '9876543219',
      });
      const resUnverified = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${unverified.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(resUnverified.status).toBe(409);

      // Self rental
      const resSelf = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(resSelf.status).toBe(409);

      // Insufficient quantity
      const resQty = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 5 });
      expect(resQty.status).toBe(409);

      // Invalid dates & excessive duration (> 365 days)
      const pastRange = futureRange(-10, 24);
      const resPast = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({ itemId, ...pastRange, quantity: 1 });
      expect(resPast.status).toBe(400);

      const resEqualDates = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({ itemId, rentTime, returnTime: rentTime, quantity: 1 });
      expect(resEqualDates.status).toBe(400);

      const maxAllowedRange = futureRange(24, 3650 * 24);
      const resMaxAllowed = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower2.token}`)
        .send({ itemId, ...maxAllowedRange, quantity: 1 });
      expect(resMaxAllowed.status).toBe(201);
      await Transaction.deleteOne({ _id: resMaxAllowed.body.transactionId });

      const tooLongRange = futureRange(24, 3651 * 24);
      const resLong = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({ itemId, ...tooLongRange, quantity: 1 });
      expect(resLong.status).toBe(400);

      // First valid request succeeds; second request by same borrower on same item blocked (409)
      const ok = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(ok.status).toBe(201);

      const dup = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(dup.status).toBe(409);

      // NOTAVAILABLE item rejected for borrower2
      await Item.updateOne({ _id: itemId }, { $set: { status: ITEM_STATUS.NOTAVAILABLE } });
      const resUnavail = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower2.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(resUnavail.status).toBe(409);

      // DELETED item rejected
      await Item.updateOne({ _id: itemId }, { $set: { status: ITEM_STATUS.DELETED } });
      const resDel = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower2.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(resDel.status).toBe(409);

      // Deactivated owner rejected cleanly when item was somehow AVAILABLE
      await Item.updateOne({ _id: itemId }, { $set: { status: ITEM_STATUS.AVAILABLE } });
      await User.updateOne({ _id: owner.userId }, { $set: { accountStatus: USER_ACCOUNT_STATUS.DELETED } });
      const resDeadOwner = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower2.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(resDeadOwner.status).toBe(409);

      // Deactivated borrower rejected with 403
      await User.updateOne({ _id: borrower2.userId }, { $set: { accountStatus: USER_ACCOUNT_STATUS.DELETED } });
      const resDeadBorrower = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower2.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 1 });
      expect(resDeadBorrower.status).toBe(403);
    });
  });

  describe('PATCH /api/transactions/:id/approve & Deterministic Concurrency', () => {
    it('approves pending request, deducts inventory atomically, sets NOTAVAILABLE at 0, and blocks non-owner & duplicate approve', async () => {
      const { rentTime, returnTime } = futureRange(24, 24);
      const txRes = await request(app)
        .post('/api/transactions/rent')
        .set('Authorization', `Bearer ${borrower1.token}`)
        .send({ itemId, rentTime, returnTime, quantity: 2 });

      // Non-owner rejected (403)
      const nonOwnerRes = await request(app)
        .patch(`/api/transactions/${txRes.body.transactionId}/approve`)
        .set('Authorization', `Bearer ${borrower1.token}`);
      expect(nonOwnerRes.status).toBe(403);

      // Owner approves -> deducts all 2 -> status NOTAVAILABLE
      const approveRes = await request(app)
        .patch(`/api/transactions/${txRes.body.transactionId}/approve`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.rentalStatus).toBe('APPROVED');

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(0);
      expect(dbItem.outstandingQuantity).toBe(2);
      expect(dbItem.status).toBe(ITEM_STATUS.NOTAVAILABLE);
      await assertInventoryInvariants(itemId);

      // Duplicate approve rejected (409) without double deduction
      const dupApprove = await request(app)
        .patch(`/api/transactions/${txRes.body.transactionId}/approve`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(dupApprove.status).toBe(409);
      expect((await Item.findById(itemId)).outstandingQuantity).toBe(2);
    });

    it('serializes two borrowers competing for the last available unit so only one can be approved', async () => {
      await Item.updateOne({ _id: itemId }, { $set: { itemQuantity: 1 } });
      const { rentTime, returnTime } = futureRange(24, 24);

      const t1 = (
        await request(app)
          .post('/api/transactions/rent')
          .set('Authorization', `Bearer ${borrower1.token}`)
          .send({ itemId, rentTime, returnTime, quantity: 1 })
      ).body.transactionId;
      const t2 = (
        await request(app)
          .post('/api/transactions/rent')
          .set('Authorization', `Bearer ${borrower2.token}`)
          .send({ itemId, rentTime, returnTime, quantity: 1 })
      ).body.transactionId;

      const barrier = createBarrier();
      let armed = true;

      const p1 = approveRental(owner.userId, t1, {
        beforeFirstCoordinationWrite: async () => {
          if (armed) {
            armed = false;
            barrier.notifyReached();
            await barrier.wait();
          }
        },
      });

      await barrier.waitForReached();
      const res2 = await approveRental(owner.userId, t2);
      barrier.release();

      expect(res2.rentalStatus).toBe(RENTAL_STATUS.APPROVED);
      await expect(p1).rejects.toMatchObject({ statusCode: 409 });

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(0);
      expect(dbItem.outstandingQuantity).toBe(1);
      expect(dbItem.status).toBe(ITEM_STATUS.NOTAVAILABLE);
      await assertInventoryInvariants(itemId);
    });

    it('prevents double inventory deduction on concurrent duplicate approval of the same transaction', async () => {
      const { rentTime, returnTime } = futureRange(24, 24);
      const t1 = (
        await request(app)
          .post('/api/transactions/rent')
          .set('Authorization', `Bearer ${borrower1.token}`)
          .send({ itemId, rentTime, returnTime, quantity: 1 })
      ).body.transactionId;

      const barrier = createBarrier();
      let armed = true;

      const p1 = approveRental(owner.userId, t1, {
        beforeFirstCoordinationWrite: async () => {
          if (armed) {
            armed = false;
            barrier.notifyReached();
            await barrier.wait();
          }
        },
      });

      await barrier.waitForReached();
      const p2 = await approveRental(owner.userId, t1);
      barrier.release();

      expect(p2.rentalStatus).toBe(RENTAL_STATUS.APPROVED);
      await expect(p1).rejects.toMatchObject({ statusCode: 409 });

      const dbItem = await Item.findById(itemId);
      expect(dbItem.itemQuantity).toBe(1);
      expect(dbItem.outstandingQuantity).toBe(1);
      await assertInventoryInvariants(itemId);
    });

    it('serializes approval vs item deletion in both commit orderings', async () => {
      const { rentTime, returnTime } = futureRange(24, 24);

      // Ordering 1: deleteItem commits first -> approveRental fails 409
      const t1 = (
        await request(app)
          .post('/api/transactions/rent')
          .set('Authorization', `Bearer ${borrower1.token}`)
          .send({ itemId, rentTime, returnTime, quantity: 1 })
      ).body.transactionId;

      const barrier1 = createBarrier();
      let armed1 = true;
      const appPromise1 = approveRental(owner.userId, t1, {
        beforeFirstCoordinationWrite: async () => {
          if (armed1) {
            armed1 = false;
            barrier1.notifyReached();
            await barrier1.wait();
          }
        },
      });
      await barrier1.waitForReached();
      await deleteItem(owner.userId, itemId);
      barrier1.release();

      await expect(appPromise1).rejects.toMatchObject({ statusCode: 409 });
      expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.DELETED);
      expect((await Transaction.findById(t1)).rentalStatus).toBe(RENTAL_STATUS.REJECTED);

      // Ordering 2: approveRental commits first -> deleteItem retries and rejects with 409
      const item2 = (
        await request(app)
          .post('/items/add')
          .set('Authorization', `Bearer ${owner.token}`)
          .send({
            itemName: 'Mic',
            categorySet: [],
            itemQuantity: 1,
            pricePerDay: 200,
            securityDeposit: 0,
          })
      ).body.itemId;
      const t2 = (
        await request(app)
          .post('/api/transactions/rent')
          .set('Authorization', `Bearer ${borrower1.token}`)
          .send({ itemId: item2, rentTime, returnTime, quantity: 1 })
      ).body.transactionId;

      const barrier2 = createBarrier();
      let armed2 = true;
      const delPromise2 = deleteItem(owner.userId, item2, {
        beforeFirstCoordinationWrite: async () => {
          if (armed2) {
            armed2 = false;
            barrier2.notifyReached();
            await barrier2.wait();
          }
        },
      });
      await barrier2.waitForReached();
      await approveRental(owner.userId, t2);
      barrier2.release();

      await expect(delPromise2).rejects.toMatchObject({ statusCode: 409 });
      expect((await Item.findById(item2)).status).toBe(ITEM_STATUS.NOTAVAILABLE);
      await assertInventoryInvariants(item2);
    });

    it('serializes approval vs owner account deactivation in both commit orderings', async () => {
      const { rentTime, returnTime } = futureRange(24, 24);
      const t1 = (
        await request(app)
          .post('/api/transactions/rent')
          .set('Authorization', `Bearer ${borrower1.token}`)
          .send({ itemId, rentTime, returnTime, quantity: 1 })
      ).body.transactionId;

      // Ordering 1: deactivateUserAccount commits first -> approveRental fails 409
      const barrier1 = createBarrier();
      let armed1 = true;
      const appPromise1 = approveRental(owner.userId, t1, {
        beforeFirstCoordinationWrite: async () => {
          if (armed1) {
            armed1 = false;
            barrier1.notifyReached();
            await barrier1.wait();
          }
        },
      });
      await barrier1.waitForReached();
      await deactivateUserAccount(owner.userId);
      barrier1.release();

      await expect(appPromise1).rejects.toMatchObject({ statusCode: 409 });
      expect((await User.findById(owner.userId)).accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);
      expect((await Transaction.findById(t1)).rentalStatus).toBe(RENTAL_STATUS.REJECTED);

      // Ordering 2: new owner, approveRental commits first -> deactivateUserAccount fails 409 and rolls back
      const owner2 = await createCustomer({
        fullName: 'Owner Two',
        phoneNumber: '9876543220',
        aadhaar: '222233334444',
      });
      const item2 = (
        await request(app)
          .post('/items/add')
          .set('Authorization', `Bearer ${owner2.token}`)
          .send({
            itemName: 'Light Kit',
            categorySet: [],
            itemQuantity: 1,
            pricePerDay: 300,
            securityDeposit: 500,
          })
      ).body.itemId;
      const t2 = (
        await request(app)
          .post('/api/transactions/rent')
          .set('Authorization', `Bearer ${borrower1.token}`)
          .send({ itemId: item2, rentTime, returnTime, quantity: 1 })
      ).body.transactionId;

      const barrier2 = createBarrier();
      let armed2 = true;
      const deactPromise2 = deactivateUserAccount(owner2.userId, {
        beforeFirstCoordinationWrite: async () => {
          if (armed2) {
            armed2 = false;
            barrier2.notifyReached();
            await barrier2.wait();
          }
        },
      });
      await barrier2.waitForReached();
      await approveRental(owner2.userId, t2);
      barrier2.release();

      await expect(deactPromise2).rejects.toMatchObject({ statusCode: 409 });
      expect((await User.findById(owner2.userId)).accountStatus).toBe(USER_ACCOUNT_STATUS.ACTIVE);
      expect((await Item.findById(item2)).status).toBe(ITEM_STATUS.NOTAVAILABLE);
      await assertInventoryInvariants(item2);
    });
  });
});
