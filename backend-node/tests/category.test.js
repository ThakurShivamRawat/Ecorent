import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Category } from '../src/models/Category.js';
import { ITEM_STATUS, Item } from '../src/models/Item.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase, TEST_ENV } from './setup/testDb.js';

describe('Module 4 Part A: Categories', () => {
  let app;
  let adminToken;
  let customerToken;
  let customerId;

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

    const adminLoginRes = await request(app).post('/admin/login').send({
      adminId: admin._id.toString(),
      password: 'AdminPass@123',
    });
    adminToken = adminLoginRes.body.token;

    const regRes = await request(app).post('/register').send({
      userFullName: 'Customer User',
      userPassword: 'Password@123',
      phoneNumber: '9876543210',
      userDob: '1998-05-14',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
    });
    customerId = regRes.body.userId;

    const custLoginRes = await request(app).post('/login').send({
      phoneNumber: '9876543210',
      userPassword: 'Password@123',
    });
    customerToken = custLoginRes.body.token;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('allows public listing and full admin CRUD while preserving categoryName on update', async () => {
    // Public list initially empty
    const emptyRes = await request(app).get('/admin/categories/list');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body).toEqual([]);

    // Admin creates category (empty image URL allowed like CategoriesPage.jsx)
    const createRes = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Cameras', categoryImageUrl: '' });
    expect(createRes.status).toBe(201);
    expect(createRes.body).toEqual({
      categoryId: expect.any(String),
      categoryName: 'Cameras',
      categoryImageUrl: '',
    });

    // Public list returns created category
    const listRes = await request(app).get('/admin/categories/list');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);

    // Admin updates image URL with same name (case-insensitive allowed)
    const updateRes = await request(app)
      .put(`/admin/categories/update/${createRes.body.categoryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        categoryName: 'cameras',
        categoryImageUrl: 'https://res.cloudinary.com/demo/image/upload/cameras.png',
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body).toEqual({
      categoryId: createRes.body.categoryId,
      categoryName: 'Cameras',
      categoryImageUrl: 'https://res.cloudinary.com/demo/image/upload/cameras.png',
    });

    // Attempting to rename category returns 409
    const renameRes = await request(app)
      .put(`/admin/categories/update/${createRes.body.categoryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        categoryName: 'DSLR Gear',
        categoryImageUrl: 'https://res.cloudinary.com/demo/image/upload/cameras.png',
      });
    expect(renameRes.status).toBe(409);

    // Admin deletes unused category
    const delRes = await request(app)
      .delete(`/admin/categories/delete/${createRes.body.categoryId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(204);
    expect((await request(app).get('/admin/categories/list')).body).toEqual([]);
  });

  it('blocks duplicate category names regardless of casing (409) and handles concurrent duplicate creation', async () => {
    const first = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Camping Gear', categoryImageUrl: '' });
    expect(first.status).toBe(201);

    const dupCase = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'cAmPiNg gEaR', categoryImageUrl: '' });
    expect(dupCase.status).toBe(409);
    expect(dupCase.body.message).toBe('Category already exists');

    // Concurrent creation race: only one succeeds (201), the other gets 409
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/admin/categories/add')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ categoryName: 'Drones', categoryImageUrl: '' }),
      request(app)
        .post('/admin/categories/add')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ categoryName: 'drones', categoryImageUrl: '' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(await Category.countDocuments({ categoryName: /^drones$/i })).toBe(1);
  });

  it('denies unauthenticated and ROLE_USER access to category mutations', async () => {
    const createRes = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Audio', categoryImageUrl: '' });

    // Unauthenticated -> 401
    expect(
      (
        await request(app)
          .post('/admin/categories/add')
          .send({ categoryName: 'Bikes', categoryImageUrl: '' })
      ).status
    ).toBe(401);

    // Customer -> 403
    expect(
      (
        await request(app)
          .post('/admin/categories/add')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ categoryName: 'Bikes', categoryImageUrl: '' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .put(`/admin/categories/update/${createRes.body.categoryId}`)
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ categoryName: 'Audio', categoryImageUrl: '' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/admin/categories/delete/${createRes.body.categoryId}`)
          .set('Authorization', `Bearer ${customerToken}`)
      ).status
    ).toBe(403);
  });

  it('blocks category deletion when assigned to active items, but allows deletion when assigned only to DELETED items', async () => {
    const catRes = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Tools', categoryImageUrl: '' });
    const categoryId = catRes.body.categoryId;

    const item = await Item.create({
      itemName: 'Power Drill',
      owner: customerId,
      ownerSnapshot: {
        ownerName: 'Customer User',
        userCity: 'Indore',
        userState: 'MP',
        userPincode: '452010',
        accountStatus: 'ACTIVE',
      },
      status: ITEM_STATUS.AVAILABLE,
      categorySet: [categoryId],
      itemQuantity: 1,
      outstandingQuantity: 0,
      pricePerDayPaise: 25000,
      securityDepositPaise: 50000,
    });

    // Assigned to AVAILABLE item -> 409
    const blockedRes = await request(app)
      .delete(`/admin/categories/delete/${categoryId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blockedRes.status).toBe(409);
    expect(blockedRes.body.message).toContain('assigned to 1 item(s)');
    expect(await Category.findById(categoryId)).not.toBeNull();

    // Soft-delete item -> category can now be deleted cleanly
    await Item.updateOne({ _id: item._id }, { $set: { status: ITEM_STATUS.DELETED } });
    const allowedRes = await request(app)
      .delete(`/admin/categories/delete/${categoryId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(allowedRes.status).toBe(204);
    expect(await Category.findById(categoryId)).toBeNull();
  });

  it('validates ObjectId params and payload fields on category endpoints', async () => {
    const badCreate = await request(app)
      .post('/admin/categories/add')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: '   ', categoryImageUrl: null });
    expect(badCreate.status).toBe(400);
    expect(badCreate.body.fieldErrors).toHaveProperty('categoryName');
    expect(badCreate.body.fieldErrors).toHaveProperty('categoryImageUrl');

    const badIdUpdate = await request(app)
      .put('/admin/categories/update/not-an-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ categoryName: 'Tools', categoryImageUrl: '' });
    expect(badIdUpdate.status).toBe(400);
    expect(badIdUpdate.body.error).toBe('Invalid Parameter Type');
  });
});
