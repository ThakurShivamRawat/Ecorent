import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ITEM_STATUS, Item } from '../src/models/Item.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { Wishlist } from '../src/models/Wishlist.js';
import { deleteItem } from '../src/services/itemService.js';
import { toggleWishlistItem } from '../src/services/wishlistService.js';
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

describe('Module 6 Part B: Wishlist & Concurrency', () => {
  let app;
  let owner;
  let user1;
  let user2;
  let itemId;
  let categoryId;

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
    if (aadhaar) {
      await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${login.body.token}`)
        .send({ userAadhaar: aadhaar });
    }
    return { userId: profile.body.userId, token: login.body.token };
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
    const adminToken = (
      await request(app).post('/admin/login').send({
        adminId: admin._id.toString(),
        password: 'AdminPass@123',
      })
    ).body.token;
    categoryId = (
      await request(app)
        .post('/admin/categories/add')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ categoryName: 'Electronics', categoryImageUrl: '' })
    ).body.categoryId;

    owner = await createCustomer({
      fullName: 'Owner',
      phoneNumber: '9876543210',
      aadhaar: '111122223333',
    });
    user1 = await createCustomer({
      fullName: 'User One',
      phoneNumber: '9876543211',
    });
    user2 = await createCustomer({
      fullName: 'User Two',
      phoneNumber: '9876543212',
    });

    itemId = (
      await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Canon Mirrorless',
          itemDescription: 'R6 Mark II',
          imageURl: 'https://res.cloudinary.com/demo/image/upload/r6.jpg',
          categorySet: [categoryId],
          itemQuantity: 2,
          pricePerDay: 900,
          securityDeposit: 2500,
        })
    ).body.itemId;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('adds and removes items via toggle, preserves React ItemDisplayResponseDTO without owner phoneNumber, and isolates per user', async () => {
    // Initially empty
    const initRes = await request(app)
      .get('/api/wishlist')
      .set('Authorization', `Bearer ${user1.token}`);
    expect(initRes.status).toBe(200);
    expect(initRes.body).toEqual([]);

    // User1 & User2 both independently wishlist same item
    expect(
      (
        await request(app)
          .post(`/api/wishlist/toggle/${itemId}`)
          .set('Authorization', `Bearer ${user1.token}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/wishlist/toggle/${itemId}`)
          .set('Authorization', `Bearer ${user2.token}`)
      ).status
    ).toBe(200);

    const list1 = await request(app)
      .get('/api/wishlist')
      .set('Authorization', `Bearer ${user1.token}`);
    expect(list1.status).toBe(200);
    expect(list1.body).toHaveLength(1);
    expect(list1.body[0]).toMatchObject({
      itemId,
      itemName: 'Canon Mirrorless',
      imageURl: 'https://res.cloudinary.com/demo/image/upload/r6.jpg',
      itemStatus: ITEM_STATUS.AVAILABLE,
      pricePerDay: 900,
      securityDeposit: 2500,
      owner: {
        ownerId: owner.userId,
        phoneNumber: null,
      },
    });

    // Toggle again removes for user1 only; user2 still retains entry
    expect(
      (
        await request(app)
          .post(`/api/wishlist/toggle/${itemId}`)
          .set('Authorization', `Bearer ${user1.token}`)
      ).status
    ).toBe(200);

    expect(
      (await request(app).get('/api/wishlist').set('Authorization', `Bearer ${user1.token}`)).body
    ).toEqual([]);
    expect(
      (await request(app).get('/api/wishlist').set('Authorization', `Bearer ${user2.token}`)).body
    ).toHaveLength(1);
  });

  it('blocks self-wishlist, DELETED item additions, missing/invalid itemIds, unauthenticated requests, and filters DELETED items on read', async () => {
    // Unauthenticated (401)
    expect((await request(app).get('/api/wishlist')).status).toBe(401);
    expect((await request(app).post(`/api/wishlist/toggle/${itemId}`)).status).toBe(401);

    // Invalid ObjectId (400) & missing item (404)
    expect(
      (
        await request(app)
          .post('/api/wishlist/toggle/not-valid')
          .set('Authorization', `Bearer ${user1.token}`)
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/wishlist/toggle/${new mongoose.Types.ObjectId().toString()}`)
          .set('Authorization', `Bearer ${user1.token}`)
      ).status
    ).toBe(404);

    // Self-wishlist blocked (409)
    const selfRes = await request(app)
      .post(`/api/wishlist/toggle/${itemId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(selfRes.status).toBe(409);

    // User1 adds item, then owner deletes item -> excluded from GET /api/wishlist, yet user1 can still toggle it off
    await request(app)
      .post(`/api/wishlist/toggle/${itemId}`)
      .set('Authorization', `Bearer ${user1.token}`);
    await Item.updateOne({ _id: itemId }, { $set: { status: ITEM_STATUS.DELETED } });

    const ghostList = await request(app)
      .get('/api/wishlist')
      .set('Authorization', `Bearer ${user1.token}`);
    expect(ghostList.status).toBe(200);
    expect(ghostList.body).toEqual([]);

    // User2 cannot newly add DELETED item (409)
    const addDeleted = await request(app)
      .post(`/api/wishlist/toggle/${itemId}`)
      .set('Authorization', `Bearer ${user2.token}`);
    expect(addDeleted.status).toBe(409);

    // User1 CAN toggle off stale deleted item (200)
    const removeDeleted = await request(app)
      .post(`/api/wishlist/toggle/${itemId}`)
      .set('Authorization', `Bearer ${user1.token}`);
    expect(removeDeleted.status).toBe(200);
    expect(await Wishlist.countDocuments({ user: user1.userId, item: itemId })).toBe(0);
  });

  it('serializes concurrent toggles accurately (NOT SAVED + 2 = NOT SAVED, SAVED + 2 = SAVED) and enforces unique { user, item } index', async () => {
    // 1. Initial state NOT SAVED + two concurrent toggles -> final state NOT SAVED (count === 0)
    const barrier1 = createBarrier();
    let armed1 = true;

    const p1 = toggleWishlistItem(user1.userId, itemId, {
      beforeWishlistMutation: async () => {
        if (armed1) {
          armed1 = false;
          barrier1.notifyReached();
          await barrier1.wait();
        }
      },
    });

    await barrier1.waitForReached();
    const p2 = toggleWishlistItem(user1.userId, itemId);
    // Allow p2 to reach the Item write lock contention window, then release p1 cleanly
    await new Promise((r) => setTimeout(r, 40));
    barrier1.release();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect([r1.wishlisted, r2.wishlisted].sort()).toEqual([false, true]);
    expect(await Wishlist.countDocuments({ user: user1.userId, item: itemId })).toBe(0);

    // 2. Single toggle inverts state once (NOT SAVED -> SAVED)
    expect(await toggleWishlistItem(user1.userId, itemId)).toEqual({ wishlisted: true });
    expect(await Wishlist.countDocuments({ user: user1.userId, item: itemId })).toBe(1);

    // 3. Initial state SAVED + two concurrent toggles -> final state SAVED (count === 1)
    const barrier2 = createBarrier();
    let armed2 = true;

    const s1 = toggleWishlistItem(user1.userId, itemId, {
      beforeWishlistMutation: async () => {
        if (armed2) {
          armed2 = false;
          barrier2.notifyReached();
          await barrier2.wait();
        }
      },
    });

    await barrier2.waitForReached();
    const s2 = toggleWishlistItem(user1.userId, itemId);
    await new Promise((r) => setTimeout(r, 40));
    barrier2.release();

    const [sr1, sr2] = await Promise.all([s1, s2]);
    expect([sr1.wishlisted, sr2.wishlisted].sort()).toEqual([false, true]);
    expect(await Wishlist.countDocuments({ user: user1.userId, item: itemId })).toBe(1);

    // 4. Direct schema insert duplicate fails with E11000
    await expect(Wishlist.create({ user: user1.userId, item: itemId })).rejects.toMatchObject({
      code: 11000,
    });
  });

  it('serializes wishlist addition vs item deletion in both commit orderings', async () => {
    // Ordering 1: deleteItem commits first -> concurrent toggleWishlistItem cannot add DELETED item (409)
    const barrier1 = createBarrier();
    let armed1 = true;

    const addPromise = toggleWishlistItem(user1.userId, itemId, {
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

    await expect(addPromise).rejects.toMatchObject({ statusCode: 409 });
    expect(await Wishlist.countDocuments({ user: user1.userId, item: itemId })).toBe(0);

    // Ordering 2: toggleWishlistItem commits addition first -> deleteItem commits soft-delete second ->
    // GET /api/wishlist hides deleted item, yet removal of saved entry still succeeds.
    const item2Id = (
      await request(app)
        .post('/items/add')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          itemName: 'Second Camera',
          categorySet: [categoryId],
          itemQuantity: 1,
          pricePerDay: 500,
          securityDeposit: 500,
        })
    ).body.itemId;

    const barrier2 = createBarrier();
    let armed2 = true;

    const delPromise = deleteItem(owner.userId, item2Id, {
      beforeFirstCoordinationWrite: async () => {
        if (armed2) {
          armed2 = false;
          barrier2.notifyReached();
          await barrier2.wait();
        }
      },
    });

    await barrier2.waitForReached();
    const addedFirst = await toggleWishlistItem(user1.userId, item2Id);
    expect(addedFirst).toEqual({ wishlisted: true });
    barrier2.release();

    await delPromise;
    expect((await Item.findById(item2Id)).status).toBe(ITEM_STATUS.DELETED);

    // Excluded from GET /api/wishlist, yet removal still succeeds
    const listRes = await request(app)
      .get('/api/wishlist')
      .set('Authorization', `Bearer ${user1.token}`);
    expect(listRes.body).toEqual([]);

    expect(await toggleWishlistItem(user1.userId, item2Id)).toEqual({ wishlisted: false });
    expect(await Wishlist.countDocuments({ user: user1.userId, item: item2Id })).toBe(0);
  });
});
