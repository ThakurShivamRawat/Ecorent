import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ITEM_STATUS, Item } from '../src/models/Item.js';
import { CANCELLATION_REASON, PAYMENT_STATUS, RENTAL_STATUS, Transaction } from '../src/models/Transaction.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase, TEST_ENV } from './setup/testDb.js';

describe('Module 4 Part C: Admin Items', () => {
  let app;
  let adminToken;
  let ownerToken;
  let ownerId;
  let borrowerId;
  let categoryId;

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
    adminToken = (
      await request(app).post('/admin/login').send({
        adminId: admin._id.toString(),
        password: 'AdminPass@123',
      })
    ).body.token;

    const catRes = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Electronics', categoryImageUrl: '' });
    categoryId = catRes.body.categoryId;

    const ownerReg = await request(app).post('/register').send({
      userFullName: 'Owner One',
      userPassword: 'Password@123',
      phoneNumber: '9876543210',
      userDob: '1997-04-12',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
    });
    ownerId = ownerReg.body.userId;
    ownerToken = (
      await request(app).post('/login').send({
        phoneNumber: '9876543210',
        userPassword: 'Password@123',
      })
    ).body.token;
    await request(app)
      .post('/profile/verify-aadhaar')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userAadhaar: '123456789012' });

    const borrowerReg = await request(app).post('/register').send({
      userFullName: 'Borrower Two',
      userPassword: 'Password@123',
      phoneNumber: '9876543211',
      userDob: '1998-05-14',
      userCity: 'Pune',
      userState: 'Maharashtra',
      userPincode: '411001',
    });
    borrowerId = borrowerReg.body.userId;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('enforces ROLE_ADMIN on GET /admin/items and returns all items including DELETED', async () => {
    const addRes = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        itemName: 'Projector',
        itemDescription: '4K',
        imageURl: 'https://img/proj.jpg',
        categorySet: [categoryId],
        itemQuantity: 2,
        pricePerDay: 800,
        securityDeposit: 2000,
      });

    await request(app)
      .delete(`/items/delete/${addRes.body.itemId}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect((await request(app).get('/admin/items')).status).toBe(401);
    expect(
      (await request(app).get('/admin/items').set('Authorization', `Bearer ${ownerToken}`)).status
    ).toBe(403);

    const adminRes = await request(app)
      .get('/admin/items')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body).toHaveLength(1);
    expect(adminRes.body[0]).toMatchObject({
      itemId: addRes.body.itemId,
      itemName: 'Projector',
      itemStatus: 'DELETED',
      imageURl: 'https://img/proj.jpg',
      itemQuantity: 2,
      pricePerDay: 800,
      securityDeposit: 2000,
      owner: {
        ownerId,
        ownerName: 'Owner One',
        phoneNumber: null,
      },
    });
  });

  it('allows admin to soft-delete items, rejects pending requests, and blocks active/returned/orphan items', async () => {
    const addRes = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        itemName: 'Speaker',
        categorySet: [categoryId],
        itemQuantity: 1,
        pricePerDay: 500,
        securityDeposit: 1000,
      });
    const itemId = addRes.body.itemId;

    // Customer denied on admin delete
    expect(
      (
        await request(app)
          .delete(`/admin/items/${itemId}`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status
    ).toBe(403);

    // Invalid & missing ObjectId checks
    expect(
      (
        await request(app)
          .delete('/admin/items/bad-id')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .delete(`/admin/items/${new mongoose.Types.ObjectId().toString()}`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status
    ).toBe(404);

    // Pending request gets rejected when admin deletes item
    const pendingTx = await Transaction.create({
      paymentStatus: PAYMENT_STATUS.UNPAID,
      rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
      cancellationReason: CANCELLATION_REASON.NONE,
      item: itemId,
      borrower: borrowerId,
      owner: ownerId,
      rentTime: '2026-12-10T10:00:00',
      rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
      returnTime: '2026-12-12T10:00:00',
      returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
      transactionTime: '2026-12-06T16:00:00',
      transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
      totalCostPaise: 100000,
      securityDepositSnapshotPaise: 100000,
      quantity: 1,
    });

    const delOk = await request(app)
      .delete(`/admin/items/${itemId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delOk.status).toBe(204);
    expect((await Item.findById(itemId)).status).toBe(ITEM_STATUS.DELETED);
    expect((await Transaction.findById(pendingTx._id)).rentalStatus).toBe(RENTAL_STATUS.REJECTED);

    // Already deleted -> 409
    expect(
      (
        await request(app)
          .delete(`/admin/items/${itemId}`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status
    ).toBe(409);

    // Blocking RETURNED rental rolls back delete
    const item2Res = await request(app)
      .post('/items/add')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        itemName: 'Laptop',
        categorySet: [categoryId],
        itemQuantity: 1,
        pricePerDay: 1500,
        securityDeposit: 5000,
      });
    await Item.updateOne(
      { _id: item2Res.body.itemId },
      { $set: { itemQuantity: 0, outstandingQuantity: 1, status: ITEM_STATUS.NOTAVAILABLE } }
    );
    await Transaction.create({
      paymentStatus: PAYMENT_STATUS.PAID,
      rentalStatus: RENTAL_STATUS.RETURNED,
      cancellationReason: CANCELLATION_REASON.NONE,
      item: item2Res.body.itemId,
      borrower: borrowerId,
      owner: ownerId,
      rentTime: '2026-12-10T10:00:00',
      rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
      returnTime: '2026-12-12T10:00:00',
      returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
      transactionTime: '2026-12-06T16:00:00',
      transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
      totalCostPaise: 300000,
      securityDepositSnapshotPaise: 500000,
      quantity: 1,
    });

    const blockedRes = await request(app)
      .delete(`/admin/items/${item2Res.body.itemId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blockedRes.status).toBe(409);
    expect((await Item.findById(item2Res.body.itemId)).status).toBe(ITEM_STATUS.NOTAVAILABLE);
  });
});
