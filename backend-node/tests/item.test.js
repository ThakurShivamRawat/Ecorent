import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Category } from '../src/models/Category.js';
import { ITEM_STATUS, Item } from '../src/models/Item.js';
import { CANCELLATION_REASON, PAYMENT_STATUS, RENTAL_STATUS, Transaction } from '../src/models/Transaction.js';
import { AADHAAR_STATUS, USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { deleteCategory } from '../src/services/categoryService.js';
import { addItem, updateItem } from '../src/services/itemService.js';
import { deactivateUserAccount } from '../src/services/userService.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase, TEST_ENV } from './setup/testDb.js';

function createBarrier() {
  let release;
  const waitPromise = new Promise((resolve) => {
    release = resolve;
  });
  let reachedResolve;
  const reachedPromise = new Promise((resolve) => {
    reachedResolve = resolve;
  });
  return {
    notifyReached: () => reachedResolve(),
    waitForReached: () => reachedPromise,
    wait: () => waitPromise,
    release: () => release(),
  };
}

describe('Module 4 Part B: Customer Items, Privacy & Concurrency', () => {
  let app;
  let adminToken;
  let catCameras;
  let catCamping;
  let owner;
  let otherUser;

  async function registerAndVerify(phone, fullName, pincode, aadhaar) {
    const reg = await request(app).post('/register').send({
      userFullName: fullName,
      userPassword: 'Password@123',
      phoneNumber: phone,
      userDob: '1997-04-12',
      userCity: pincode === '452010' ? 'Indore' : 'Pune',
      userState: pincode === '452010' ? 'Madhya Pradesh' : 'Maharashtra',
      userPincode: pincode,
    });
    const login = await request(app).post('/login').send({
      phoneNumber: phone,
      userPassword: 'Password@123',
    });
    const token = login.body.token;
    if (aadhaar) {
      await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${token}`)
        .send({ userAadhaar: aadhaar });
    }
    return { userId: reg.body.userId, token, phoneNumber: phone };
  }

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp(TEST_ENV);
  });

  beforeEach(async () => {
    await clearTestDatabase();

    const adminHash = await bcrypt.hash('AdminPass@123', 10);
    const admin = await User.create({
      userFullName: 'Admin',
      userPassword: adminHash,
      phoneNumber: '9111111111',
      userDob: '1990-01-01',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
      role: USER_ROLES.ADMIN,
      accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
    });
    const adminLogin = await request(app).post('/admin/login').send({
      adminId: admin._id.toString(),
      password: 'AdminPass@123',
    });
    adminToken = adminLogin.body.token;

    const c1 = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Cameras', categoryImageUrl: 'https://img/cam.png' });
    const c2 = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Camping', categoryImageUrl: '' });
    catCameras = c1.body;
    catCamping = c2.body;

    owner = await registerAndVerify('9876543210', 'Priya Owner', '452010', '123456789012');
    otherUser = await registerAndVerify('9876543211', 'Arjun Borrower', '411001', '123456789013');
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe('POST /items/add', () => {
    it('blocks unverified Aadhaar user with 409 and allows verified user with exact DTO shape', async () => {
      const unverified = await registerAndVerify('9876543212', 'Unverified User', '452010', null);

      const blocked = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${unverified.token}`)
        .send({
          itemName: 'Canon EOS',
          itemDescription: '24MP DSLR',
          imageURl: 'https://res.cloudinary.com/demo/image/upload/cam.jpg',
          categorySet: [catCameras.categoryId],
          itemQuantity: 2,
          pricePerDay: 499.5,
          securityDeposit: 1500.25,
        });
      expect(blocked.status).toBe(409);
      expect(blocked.body.message).toContain('Aadhaar');

      const created = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Canon EOS R6',
          itemDescription: 'Mirrorless camera',
          imageURl: 'https://res.cloudinary.com/demo/image/upload/cam.jpg',
          categorySet: [catCameras.categoryId, catCamping.categoryId],
          itemQuantity: 2,
          pricePerDay: 499.5,
          securityDeposit: 1500.25,
        });

      expect(created.status).toBe(201);
      expect(created.body).toEqual({
        itemId: expect.any(String),
        imageURl: 'https://res.cloudinary.com/demo/image/upload/cam.jpg',
        itemDescription: 'Mirrorless camera',
        status: 'AVAILABLE',
        categorySet: expect.arrayContaining([
          expect.objectContaining({ categoryId: catCameras.categoryId, categoryName: 'Cameras' }),
          expect.objectContaining({ categoryId: catCamping.categoryId, categoryName: 'Camping' }),
        ]),
        itemQuantity: 2,
        pricePerDay: 499.5,
        securityDeposit: 1500.25,
      });

      // Verify exact integer paise in DB
      const dbItem = await Item.findById(created.body.itemId);
      expect(dbItem.pricePerDayPaise).toBe(49950);
      expect(dbItem.securityDepositPaise).toBe(150025);
      expect(dbItem.outstandingQuantity).toBe(0);
    });

    it('rejects invalid price, deposit, quantity, and category IDs', async () => {
      const badInputs = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: '   ',
          categorySet: ['not-an-objectid'],
          itemQuantity: 0,
          pricePerDay: 0.99,
          securityDeposit: -10,
        });

      expect(badInputs.status).toBe(400);
      expect(badInputs.body.fieldErrors).toHaveProperty('itemName');
      expect(badInputs.body.fieldErrors).toHaveProperty('categorySet');
      expect(badInputs.body.fieldErrors).toHaveProperty('itemQuantity');
      expect(badInputs.body.fieldErrors).toHaveProperty('pricePerDay');
      expect(badInputs.body.fieldErrors).toHaveProperty('securityDeposit');

      // > 2 decimal places rejected
      const badDecimals = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Lens',
          categorySet: [],
          itemQuantity: 1,
          pricePerDay: 100.123,
          securityDeposit: 0,
        });
      expect(badDecimals.status).toBe(400);
      expect(badDecimals.body.fieldErrors).toHaveProperty('pricePerDay');

      // Non-existent category ObjectId -> 404
      const missingCat = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Lens',
          categorySet: [new mongoose.Types.ObjectId().toString()],
          itemQuantity: 1,
          pricePerDay: 100,
          securityDeposit: 0,
        });
      expect(missingCat.status).toBe(404);
    });
  });

  describe('PUT /items/update/:itemId & DELETE /items/delete/:itemId (IDOR, Deleted & Quantity Limits)', () => {
    let itemId;

    beforeEach(async () => {
      const res = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Camping Tent',
          itemDescription: '4 person tent',
          imageURl: 'https://img/tent.jpg',
          categorySet: [catCamping.categoryId],
          itemQuantity: 5,
          pricePerDay: 300,
          securityDeposit: 500,
        });
      itemId = res.body.itemId;
    });

    it('blocks non-owner updates and deletions with 403 (IDOR protection)', async () => {
      const updRes = await request(app)
        .put(`/items/update/${itemId}`)
        .set('Authorization', `Bearer ${otherUser.token}`)
        .send({
          itemName: 'Hijacked Tent',
          categorySet: [catCamping.categoryId],
          itemQuantity: 1,
          pricePerDay: 10,
          securityDeposit: 0,
        });
      expect(updRes.status).toBe(403);

      const delRes = await request(app)
        .delete(`/items/delete/${itemId}`)
        .set('Authorization', `Bearer ${otherUser.token}`);
      expect(delRes.status).toBe(403);
      expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.AVAILABLE);
    });

    it('toggles AVAILABLE/NOTAVAILABLE on valid quantity update, enforces max 10000 invariant, and protects DELETED items', async () => {
      // Setting quantity to 0 marks NOTAVAILABLE
      const zeroRes = await request(app)
        .put(`/items/update/${itemId}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Camping Tent',
          itemDescription: 'Updated',
          imageURl: '',
          categorySet: [catCamping.categoryId],
          itemQuantity: 0,
          pricePerDay: 350,
          securityDeposit: 500,
        });
      expect(zeroRes.status).toBe(200);
      expect(zeroRes.body.status).toBe(ITEM_STATUS.NOTAVAILABLE);

      // Simulate 5 units currently rented out (outstandingQuantity = 5)
      await Item.updateOne({ _id: itemId }, { $set: { outstandingQuantity: 5 } });

      // Setting available quantity to 9996 would make 9996 + 5 = 10001 > 10000 -> 409
      const overflowRes = await request(app)
        .put(`/items/update/${itemId}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Camping Tent',
          categorySet: [catCamping.categoryId],
          itemQuantity: 9996,
          pricePerDay: 350,
          securityDeposit: 500,
        });
      expect(overflowRes.status).toBe(409);

      // Setting 9995 (9995 + 5 = 10000) succeeds and sets AVAILABLE
      const okCapRes = await request(app)
        .put(`/items/update/${itemId}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Camping Tent',
          categorySet: [catCamping.categoryId],
          itemQuantity: 9995,
          pricePerDay: 350,
          securityDeposit: 500,
        });
      expect(okCapRes.status).toBe(200);
      expect(okCapRes.body.status).toBe(ITEM_STATUS.AVAILABLE);

      // Reset outstandingQuantity to 0, delete item, and verify update cannot reactivate DELETED item
      await Item.updateOne({ _id: itemId }, { $set: { outstandingQuantity: 0 } });
      const delRes = await request(app)
        .delete(`/items/delete/${itemId}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(delRes.status).toBe(204);

      const postDeleteUpd = await request(app)
        .put(`/items/update/${itemId}`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Resurrected Tent',
          categorySet: [catCamping.categoryId],
          itemQuantity: 3,
          pricePerDay: 350,
          securityDeposit: 500,
        });
      expect(postDeleteUpd.status).toBe(409);
      expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.DELETED);
    });

    it('rejects PENDING_APPROVAL requests on item delete and blocks delete when APPROVED/ACTIVE/RETURNED exist', async () => {
      const pendingTx = await Transaction.create({
        paymentStatus: PAYMENT_STATUS.UNPAID,
        rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
        cancellationReason: CANCELLATION_REASON.NONE,
        item: itemId,
        borrower: otherUser.userId,
        owner: owner.userId,
        rentTime: '2026-12-10T10:00:00',
        rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
        returnTime: '2026-12-12T10:00:00',
        returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
        transactionTime: '2026-12-06T16:00:00',
        transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
        totalCostPaise: 60000,
        securityDepositSnapshotPaise: 50000,
        quantity: 1,
      });

      const delOk = await request(app)
        .delete(`/items/delete/${itemId}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(delOk.status).toBe(204);
      expect((await Transaction.findById(pendingTx._id)).rentalStatus).toBe(
        RENTAL_STATUS.REJECTED
      );

      // Fresh item with APPROVED rental cannot be deleted
      const item2Res = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Drone',
          categorySet: [catCameras.categoryId],
          itemQuantity: 1,
          pricePerDay: 1000,
          securityDeposit: 2000,
        });
      await Transaction.create({
        paymentStatus: PAYMENT_STATUS.UNPAID,
        rentalStatus: RENTAL_STATUS.APPROVED,
        cancellationReason: CANCELLATION_REASON.NONE,
        item: item2Res.body.itemId,
        borrower: otherUser.userId,
        owner: owner.userId,
        rentTime: '2026-12-10T10:00:00',
        rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
        returnTime: '2026-12-12T10:00:00',
        returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
        transactionTime: '2026-12-06T16:00:00',
        transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
        totalCostPaise: 200000,
        securityDepositSnapshotPaise: 200000,
        quantity: 1,
      });

      const blockedDel = await request(app)
        .delete(`/items/delete/${item2Res.body.itemId}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(blockedDel.status).toBe(409);
      expect((await Item.findById(item2Res.body.itemId)).status).toBe(ITEM_STATUS.AVAILABLE);
    });
  });

  describe('GET /items/display, GET /items/display/:itemId & GET /items/search', () => {
    let availableItemId;
    let unavailableItemId;

    beforeEach(async () => {
      const r1 = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Sony Alpha DSLR',
          itemDescription: 'Full frame camera',
          imageURl: 'https://img/sony.jpg',
          categorySet: [catCameras.categoryId],
          itemQuantity: 2,
          pricePerDay: 1200,
          securityDeposit: 3000,
        });
      availableItemId = r1.body.itemId;

      const r2 = await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Out of Stock Tent',
          categorySet: [catCamping.categoryId],
          itemQuantity: 1,
          pricePerDay: 400,
          securityDeposit: 500,
        });
      unavailableItemId = r2.body.itemId;
      await Item.updateOne(
        { _id: unavailableItemId },
        { $set: { itemQuantity: 0, status: ITEM_STATUS.NOTAVAILABLE } }
      );
    });

    it('requires authentication on GET /items/display and excludes DELETED items', async () => {
      expect((await request(app).get('/items/display')).status).toBe(401);

      const myItems = await request(app)
        .get('/items/display')
        .set('Authorization', `Bearer ${owner.token}`);
      expect(myItems.status).toBe(200);
      expect(myItems.body).toHaveLength(2);
      expect(myItems.body[0]).toHaveProperty('itemStatus');
      expect(myItems.body[0].owner.phoneNumber).toBe(owner.phoneNumber);
    });

    it('enforces phone-number privacy and NOTAVAILABLE visibility on GET /items/display/:itemId', async () => {
      // Anonymous sees AVAILABLE item with phoneNumber: null
      const anonRes = await request(app).get(`/items/display/${availableItemId}`);
      expect(anonRes.status).toBe(200);
      expect(anonRes.body.itemStatus).toBe('AVAILABLE');
      expect(anonRes.body.owner.phoneNumber).toBeNull();

      // Anonymous blocked from NOTAVAILABLE item (409)
      expect((await request(app).get(`/items/display/${unavailableItemId}`)).status).toBe(409);

      // Borrower with PENDING_APPROVAL still has phoneNumber masked (null)
      const tx = await Transaction.create({
        paymentStatus: PAYMENT_STATUS.UNPAID,
        rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
        cancellationReason: CANCELLATION_REASON.NONE,
        item: availableItemId,
        borrower: otherUser.userId,
        owner: owner.userId,
        rentTime: '2026-12-10T10:00:00',
        rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
        returnTime: '2026-12-12T10:00:00',
        returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
        transactionTime: '2026-12-06T16:00:00',
        transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
        totalCostPaise: 240000,
        securityDepositSnapshotPaise: 300000,
        quantity: 1,
      });

      const pendingView = await request(app)
        .get(`/items/display/${availableItemId}`)
        .set('Authorization', `Bearer ${otherUser.token}`);
      expect(pendingView.status).toBe(200);
      expect(pendingView.body.owner.phoneNumber).toBeNull();

      // Once APPROVED, borrower sees owner phoneNumber
      await Transaction.updateOne({ _id: tx._id }, { $set: { rentalStatus: RENTAL_STATUS.APPROVED } });
      const approvedView = await request(app)
        .get(`/items/display/${availableItemId}`)
        .set('Authorization', `Bearer ${otherUser.token}`);
      expect(approvedView.status).toBe(200);
      expect(approvedView.body.owner.phoneNumber).toBe(owner.phoneNumber);

      // DELETED item returns 404
      await Item.updateOne({ _id: availableItemId }, { $set: { status: ITEM_STATUS.DELETED } });
      expect((await request(app).get(`/items/display/${availableItemId}`)).status).toBe(404);
    });

    it('filters search by query keywords, categoryId, and pincode and excludes inactive/deleted items', async () => {
      await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${otherUser.token}`)
        .send({
          itemName: 'GoPro Hero',
          categorySet: [catCameras.categoryId],
          itemQuantity: 1,
          pricePerDay: 600,
          securityDeposit: 1000,
        });

      const all = await request(app).get('/items/search');
      expect(all.status).toBe(200);
      expect(all.body).toHaveLength(2);
      expect(all.body[0]).toHaveProperty('status', 'AVAILABLE');

      const byKeyword = await request(app)
        .get('/items/search')
        .query({ query: 'sony dslr' });
      expect(byKeyword.body).toHaveLength(1);
      expect(byKeyword.body[0].itemName).toBe('Sony Alpha DSLR');

      const byPincode = await request(app)
        .get('/items/search')
        .query({ pincode: '411001', categoryId: catCameras.categoryId });
      expect(byPincode.body).toHaveLength(1);
      expect(byPincode.body[0].itemName).toBe('GoPro Hero');

      const badCatQuery = await request(app)
        .get('/items/search')
        .query({ categoryId: 'bad-id' });
      expect(badCatQuery.status).toBe(400);
    });
  });

  describe('Deterministic Concurrency Tests (Items vs Categories / Owner / Rentals)', () => {
    it('serializes deleteCategory vs concurrent addItem in both commit orderings', async () => {
      // Ordering 1: deleteCategory commits first -> addItem fails 404
      const barrier1 = createBarrier();
      let armed1 = true;

      const addPromise1 = addItem(
        owner.userId,
        {
          itemName: 'Concurrent Camera',
          itemDescription: '',
          imageURl: '',
          categorySet: [catCameras.categoryId],
          itemQuantity: 1,
          pricePerDayPaise: 50000,
          securityDepositPaise: 0,
        },
        {
          beforeFirstCoordinationWrite: async () => {
            if (armed1) {
              armed1 = false;
              barrier1.notifyReached();
              await barrier1.wait();
            }
          },
        }
      );

      await barrier1.waitForReached();
      await deleteCategory(catCameras.categoryId);
      barrier1.release();

      await expect(addPromise1).rejects.toMatchObject({ statusCode: 404 });
      expect(await Category.findById(catCameras.categoryId)).toBeNull();
      expect(await Item.countDocuments({ categorySet: catCameras.categoryId })).toBe(0);

      // Ordering 2: addItem commits first -> deleteCategory retries and aborts with 409
      const barrier2 = createBarrier();
      let armed2 = true;

      const delPromise2 = deleteCategory(catCamping.categoryId, {
        beforeFirstCoordinationWrite: async () => {
          if (armed2) {
            armed2 = false;
            barrier2.notifyReached();
            await barrier2.wait();
          }
        },
      });

      await barrier2.waitForReached();
      const added = await addItem(owner.userId, {
        itemName: 'Concurrent Tent',
        itemDescription: '',
        imageURl: '',
        categorySet: [catCamping.categoryId],
        itemQuantity: 1,
        pricePerDayPaise: 40000,
        securityDepositPaise: 0,
      });
      barrier2.release();

      await expect(delPromise2).rejects.toMatchObject({ statusCode: 409 });
      expect(await Category.findById(catCamping.categoryId)).not.toBeNull();
      expect((await Item.findById(added.itemId)).status).toBe(ITEM_STATUS.AVAILABLE);
    });

    it('serializes deleteCategory vs concurrent updateItem adding the category', async () => {
      const created = await addItem(owner.userId, {
        itemName: 'Tripod',
        itemDescription: '',
        imageURl: '',
        categorySet: [],
        itemQuantity: 1,
        pricePerDayPaise: 20000,
        securityDepositPaise: 0,
      });

      const barrier = createBarrier();
      let armed = true;

      const updatePromise = updateItem(
        owner.userId,
        created.itemId,
        {
          itemName: 'Tripod',
          itemDescription: '',
          imageURl: '',
          categorySet: [catCameras.categoryId],
          itemQuantity: 1,
          pricePerDayPaise: 20000,
          securityDepositPaise: 0,
        },
        {
          beforeFirstCoordinationWrite: async () => {
            if (armed) {
              armed = false;
              barrier.notifyReached();
              await barrier.wait();
            }
          },
        }
      );

      await barrier.waitForReached();
      await deleteCategory(catCameras.categoryId);
      barrier.release();

      await expect(updatePromise).rejects.toMatchObject({ statusCode: 404 });
      expect((await Item.findById(created.itemId)).categorySet).toHaveLength(0);

      // Reverse ordering: updateItem commits first adding catCamping -> deleteCategory aborts with 409
      const barrier2 = createBarrier();
      let armed2 = true;
      const delPromise = deleteCategory(catCamping.categoryId, {
        beforeFirstCoordinationWrite: async () => {
          if (armed2) {
            armed2 = false;
            barrier2.notifyReached();
            await barrier2.wait();
          }
        },
      });

      await barrier2.waitForReached();
      await updateItem(owner.userId, created.itemId, {
        itemName: 'Tripod',
        itemDescription: '',
        imageURl: '',
        categorySet: [catCamping.categoryId],
        itemQuantity: 1,
        pricePerDayPaise: 20000,
        securityDepositPaise: 0,
      });
      barrier2.release();

      await expect(delPromise).rejects.toMatchObject({ statusCode: 409 });
      expect(await Category.findById(catCamping.categoryId)).not.toBeNull();
      expect((await Item.findById(created.itemId)).categorySet.map(String)).toContain(
        catCamping.categoryId
      );
    });

    it('serializes concurrent updateItem (qty -> 0) vs rental initiation coordination write', async () => {
      const created = await addItem(owner.userId, {
        itemName: 'Gimbal',
        itemDescription: '',
        imageURl: '',
        categorySet: [catCameras.categoryId],
        itemQuantity: 1,
        pricePerDayPaise: 50000,
        securityDepositPaise: 0,
      });

      const barrier = createBarrier();
      let armed = true;

      // Simulate initiateRental pausing before its Item coordination write
      const rentPromise = (async () => {
        const s = await mongoose.startSession();
        try {
          let inserted = false;
          await s.withTransaction(async () => {
            if (armed) {
              armed = false;
              barrier.notifyReached();
              await barrier.wait();
            }
            const item = await Item.findOneAndUpdate(
              {
                _id: created.itemId,
                status: ITEM_STATUS.AVAILABLE,
                itemQuantity: { $gte: 1 },
                owner: { $ne: otherUser.userId },
              },
              { $inc: { bookingVersion: 1 } },
              { session: s, new: true }
            );
            if (!item) {
              throw new Error('ITEM_UNAVAILABLE');
            }
            await Transaction.create(
              [
                {
                  paymentStatus: PAYMENT_STATUS.UNPAID,
                  rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
                  cancellationReason: CANCELLATION_REASON.NONE,
                  item: created.itemId,
                  borrower: otherUser.userId,
                  owner: owner.userId,
                  rentTime: '2026-12-10T10:00:00',
                  rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
                  returnTime: '2026-12-12T10:00:00',
                  returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
                  transactionTime: '2026-12-06T16:00:00',
                  transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
                  totalCostPaise: 100000,
                  securityDepositSnapshotPaise: 0,
                  quantity: 1,
                },
              ],
              { session: s }
            );
            inserted = true;
          });
          return inserted;
        } finally {
          await s.endSession();
        }
      })();

      await barrier.waitForReached();
      await updateItem(owner.userId, created.itemId, {
        itemName: 'Gimbal',
        itemDescription: '',
        imageURl: '',
        categorySet: [catCameras.categoryId],
        itemQuantity: 0,
        pricePerDayPaise: 50000,
        securityDepositPaise: 0,
      });
      barrier.release();

      await expect(rentPromise).rejects.toThrow('ITEM_UNAVAILABLE');
      expect(await Transaction.countDocuments({ item: created.itemId })).toBe(0);
    });

    it('blocks addItem when owner deactivation commits first', async () => {
      const barrier = createBarrier();
      let armed = true;

      const addPromise = addItem(
        owner.userId,
        {
          itemName: 'Late Listing',
          itemDescription: '',
          imageURl: '',
          categorySet: [catCameras.categoryId],
          itemQuantity: 1,
          pricePerDayPaise: 30000,
          securityDepositPaise: 0,
        },
        {
          beforeFirstCoordinationWrite: async () => {
            if (armed) {
              armed = false;
              barrier.notifyReached();
              await barrier.wait();
            }
          },
        }
      );

      await barrier.waitForReached();
      await deactivateUserAccount(owner.userId);
      barrier.release();

      await expect(addPromise).rejects.toMatchObject({ statusCode: 403 });
      expect(await Item.countDocuments({ owner: owner.userId })).toBe(0);
    });
  });
});
