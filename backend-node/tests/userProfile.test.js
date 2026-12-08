import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ITEM_STATUS, Item } from '../src/models/Item.js';
import { CANCELLATION_REASON, PAYMENT_STATUS, RENTAL_STATUS, Transaction } from '../src/models/Transaction.js';
import { AADHAAR_STATUS, USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { deactivateUserAccount, updateUserProfile } from '../src/services/userService.js';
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

describe('Module 3: User & Profile Management', () => {
  let app;

  const userPayload = {
    userFullName: 'Priya Sharma',
    userPassword: 'Password@123',
    phoneNumber: '9876543210',
    userDob: '1998-05-14',
    userCity: 'Indore',
    userState: 'Madhya Pradesh',
    userPincode: '452010',
  };

  const otherUserPayload = {
    userFullName: 'Arjun Verma',
    userPassword: 'Password@123',
    phoneNumber: '9876543219',
    userDob: '1995-08-20',
    userCity: 'Bhopal',
    userState: 'Madhya Pradesh',
    userPincode: '462001',
  };

  async function registerAndLogin(payload) {
    const reg = await request(app).post('/register').send(payload);
    expect(reg.status).toBe(201);
    const login = await request(app).post('/login').send({
      phoneNumber: payload.phoneNumber,
      userPassword: payload.userPassword,
    });
    expect(login.status).toBe(200);
    return { userId: reg.body.userId, token: login.body.token };
  }

  async function createSampleItem(ownerId, overrides = {}) {
    const owner = await User.findById(ownerId);
    return Item.create({
      itemName: 'DSLR Camera',
      itemDescription: 'Canon EOS',
      imageURl: 'https://res.cloudinary.com/demo/image/upload/cam.jpg',
      owner: ownerId,
      ownerSnapshot: {
        ownerName: owner.userFullName,
        userCity: owner.userCity,
        userState: owner.userState,
        userPincode: owner.userPincode,
        accountStatus: owner.accountStatus,
      },
      status: ITEM_STATUS.AVAILABLE,
      itemQuantity: 2,
      outstandingQuantity: 0,
      pricePerDayPaise: 50000,
      securityDepositPaise: 200000,
      ...overrides,
    });
  }

  async function createSampleTransaction({ item, borrowerId, ownerId, rentalStatus, quantity = 1 }) {
    return Transaction.create({
      paymentStatus:
        rentalStatus === RENTAL_STATUS.ACTIVE || rentalStatus === RENTAL_STATUS.RETURNED
          ? PAYMENT_STATUS.PAID
          : PAYMENT_STATUS.UNPAID,
      rentalStatus,
      cancellationReason: CANCELLATION_REASON.NONE,
      item: item._id,
      borrower: borrowerId,
      owner: ownerId,
      rentTime: '2026-12-10T10:00:00',
      rentTimeMs: Date.UTC(2026, 11, 10, 10, 0, 0),
      returnTime: '2026-12-12T10:00:00',
      returnTimeMs: Date.UTC(2026, 11, 12, 10, 0, 0),
      transactionTime: '2026-12-06T16:00:00',
      transactionTimeMs: Date.UTC(2026, 11, 6, 16, 0, 0),
      totalCostPaise: 100000,
      securityDepositSnapshotPaise: 200000,
      quantity,
    });
  }

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp(TEST_ENV);
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe('GET /profile', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app).get('/profile');
      expect(res.status).toBe(401);
    });

    it('returns ProfileInfoDTO with null Aadhaar initially and masked Aadhaar after verification', async () => {
      const { userId, token } = await registerAndLogin(userPayload);

      const resBefore = await request(app)
        .get('/profile')
        .set('Authorization', `Bearer ${token}`);

      expect(resBefore.status).toBe(200);
      expect(resBefore.body).toEqual({
        userId,
        userFullName: 'Priya Sharma',
        userAadhaar: null,
        userDob: '1998-05-14',
        userCity: 'Indore',
        userState: 'Madhya Pradesh',
        userPincode: '452010',
        phoneNumber: '9876543210',
        verificationStatus: 'NOT_VERIFIED',
      });
      expect(resBefore.body.userPassword).toBeUndefined();
      expect(resBefore.body.role).toBeUndefined();

      await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${token}`)
        .send({ userAadhaar: '123456789012' });

      const resAfter = await request(app)
        .get('/profile')
        .set('Authorization', `Bearer ${token}`);

      expect(resAfter.status).toBe(200);
      expect(resAfter.body.userAadhaar).toBe('XXXXXXXX9012');
      expect(resAfter.body.verificationStatus).toBe('VERIFIED');
      expect(JSON.stringify(resAfter.body)).not.toContain('123456789012');
    });
  });

  describe('PUT /profile/update', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app).put('/profile/update').send({
        userFullName: 'New Name',
        userCity: 'Pune',
        userState: 'Maharashtra',
        userPincode: '411001',
        userDob: '1998-05-14',
      });
      expect(res.status).toBe(401);
    });

    it('updates allowed fields, syncs owned Item ownerSnapshot, and ignores protected fields', async () => {
      const { userId, token } = await registerAndLogin(userPayload);
      const item = await createSampleItem(userId);

      const res = await request(app)
        .put('/profile/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          userFullName: 'Priya S.',
          userCity: 'Pune',
          userState: 'Maharashtra',
          userPincode: '411001',
          userDob: '1997-11-20',
          // Protected fields that must be ignored
          role: 'ROLE_ADMIN',
          accountStatus: 'DELETED',
          phoneNumber: '9999999999',
          userPassword: 'HackedPassword@1',
          userAadhaar: '999988887777',
          verificationStatus: 'VERIFIED',
        });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        userId,
        userFullName: 'Priya S.',
        userAadhaar: null,
        userDob: '1997-11-20',
        userCity: 'Pune',
        userState: 'Maharashtra',
        userPincode: '411001',
        phoneNumber: '9876543210',
        verificationStatus: 'NOT_VERIFIED',
      });

      const dbUser = await User.findById(userId).select('+userPassword +userAadhaar');
      expect(dbUser.role).toBe(USER_ROLES.USER);
      expect(dbUser.accountStatus).toBe(USER_ACCOUNT_STATUS.ACTIVE);
      expect(dbUser.phoneNumber).toBe('9876543210');
      expect(dbUser.userAadhaar).toBeUndefined();
      expect(dbUser.verificationStatus).toBe(AADHAAR_STATUS.NOT_VERIFIED);

      const refreshedItem = await Item.findById(item._id);
      expect(refreshedItem.ownerSnapshot).toMatchObject({
        ownerName: 'Priya S.',
        userCity: 'Pune',
        userState: 'Maharashtra',
        userPincode: '411001',
      });
    });

    it('returns 400 with fieldErrors for invalid pincode, DOB, future DOB, or blank fields', async () => {
      const { token } = await registerAndLogin(userPayload);

      const res = await request(app)
        .put('/profile/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          userFullName: '  ',
          userCity: '',
          userState: 'Maharashtra',
          userPincode: '4110',
          userDob: '2026-02-30',
        });

      expect(res.status).toBe(400);
      expect(res.body.fieldErrors).toHaveProperty('userFullName');
      expect(res.body.fieldErrors).toHaveProperty('userCity');
      expect(res.body.fieldErrors).toHaveProperty('userPincode');
      expect(res.body.fieldErrors).toHaveProperty('userDob');

      // Same-year future date (tomorrow) must also be rejected
      const futureDob = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
      const futureRes = await request(app)
        .put('/profile/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          userFullName: 'Priya Sharma',
          userCity: 'Pune',
          userState: 'Maharashtra',
          userPincode: '411001',
          userDob: futureDob,
        });
      expect(futureRes.status).toBe(400);
      expect(futureRes.body.fieldErrors).toHaveProperty('userDob');
    });

    it('synchronizes addItem vs updateUserProfile deterministically when addItem commits first', async () => {
      const { userId, token } = await registerAndLogin(userPayload);
      await User.updateOne(
        { _id: userId },
        { $set: { verificationStatus: AADHAAR_STATUS.VERIFIED } }
      );
      const existingItem = await createSampleItem(userId, { itemName: 'Existing Tripod' });

      const barrier = createBarrier();
      let armed = true;

      const updatePromise = updateUserProfile(
        userId,
        {
          userFullName: 'Priya Concurrent',
          userCity: 'Pune',
          userState: 'Maharashtra',
          userPincode: '411001',
          userDob: '1998-05-14',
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

      // Concurrent addItem locks User and inserts new Item with old snapshot first
      const addSession = await mongoose.startSession();
      let newItemId;
      try {
        await addSession.withTransaction(async () => {
          const lockedOwner = await User.findOneAndUpdate(
            {
              _id: userId,
              accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
              verificationStatus: AADHAAR_STATUS.VERIFIED,
            },
            { $inc: { rentalRequestVersion: 1 } },
            { session: addSession, new: true }
          );
          const [created] = await Item.create(
            [
              {
                itemName: 'Concurrent Lens',
                owner: userId,
                ownerSnapshot: {
                  ownerName: lockedOwner.userFullName,
                  userCity: lockedOwner.userCity,
                  userState: lockedOwner.userState,
                  userPincode: lockedOwner.userPincode,
                  accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
                },
                status: ITEM_STATUS.AVAILABLE,
                itemQuantity: 1,
                outstandingQuantity: 0,
                pricePerDayPaise: 80000,
                securityDepositPaise: 200000,
              },
            ],
            { session: addSession }
          );
          newItemId = created._id;
        });
      } finally {
        await addSession.endSession();
      }

      barrier.release();
      const result = await updatePromise;
      expect(result.userFullName).toBe('Priya Concurrent');

      const finalUser = await User.findById(userId);
      const allOwnedItems = await Item.find({ owner: userId });
      expect(allOwnedItems).toHaveLength(2);
      expect(allOwnedItems.map((i) => i._id.toString())).toContain(existingItem._id.toString());
      expect(allOwnedItems.map((i) => i._id.toString())).toContain(newItemId.toString());

      for (const item of allOwnedItems) {
        expect(item.ownerSnapshot).toMatchObject({
          ownerName: finalUser.userFullName,
          userCity: finalUser.userCity,
          userState: finalUser.userState,
          userPincode: finalUser.userPincode,
        });
      }
      expect(token).toBeTruthy();
    });

    it('synchronizes addItem vs updateUserProfile deterministically when updateUserProfile commits first', async () => {
      const { userId } = await registerAndLogin(userPayload);
      await User.updateOne(
        { _id: userId },
        { $set: { verificationStatus: AADHAAR_STATUS.VERIFIED } }
      );
      await createSampleItem(userId, { itemName: 'Existing Mic' });

      const barrier = createBarrier();
      let armed = true;
      let newItemId;

      const addPromise = (async () => {
        const addSession = await mongoose.startSession();
        try {
          await addSession.withTransaction(async () => {
            if (armed) {
              armed = false;
              barrier.notifyReached();
              await barrier.wait();
            }

            const lockedOwner = await User.findOneAndUpdate(
              {
                _id: userId,
                accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
                verificationStatus: AADHAAR_STATUS.VERIFIED,
              },
              { $inc: { rentalRequestVersion: 1 } },
              { session: addSession, new: true }
            );
            const [created] = await Item.create(
              [
                {
                  itemName: 'Post-Update Gimbal',
                  owner: userId,
                  ownerSnapshot: {
                    ownerName: lockedOwner.userFullName,
                    userCity: lockedOwner.userCity,
                    userState: lockedOwner.userState,
                    userPincode: lockedOwner.userPincode,
                    accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
                  },
                  status: ITEM_STATUS.AVAILABLE,
                  itemQuantity: 1,
                  outstandingQuantity: 0,
                  pricePerDayPaise: 90000,
                  securityDepositPaise: 300000,
                },
              ],
              { session: addSession }
            );
            newItemId = created._id;
          });
        } finally {
          await addSession.endSession();
        }
      })();

      await barrier.waitForReached();

      await updateUserProfile(userId, {
        userFullName: 'Priya Updated First',
        userCity: 'Mumbai',
        userState: 'Maharashtra',
        userPincode: '400001',
        userDob: '1998-05-14',
      });

      barrier.release();
      await addPromise;

      const finalUser = await User.findById(userId);
      const allOwnedItems = await Item.find({ owner: userId });
      expect(allOwnedItems).toHaveLength(2);
      expect(allOwnedItems.some((i) => i._id.equals(newItemId))).toBe(true);

      for (const item of allOwnedItems) {
        expect(item.ownerSnapshot).toMatchObject({
          ownerName: finalUser.userFullName,
          userCity: finalUser.userCity,
          userState: finalUser.userState,
          userPincode: finalUser.userPincode,
        });
      }
    });
  });

  describe('POST /profile/verify-aadhaar', () => {
    it('validates 12 numeric digits, masks response, and enforces uniqueness', async () => {
      const user1 = await registerAndLogin(userPayload);
      const user2 = await registerAndLogin(otherUserPayload);

      const badFormat = await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${user1.token}`)
        .send({ userAadhaar: '12345abc9012' });
      expect(badFormat.status).toBe(400);
      expect(badFormat.body.fieldErrors).toHaveProperty('userAadhaar');

      const verifyRes = await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${user1.token}`)
        .send({ userAadhaar: '123456789012' });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.verificationStatus).toBe('VERIFIED');
      expect(verifyRes.body.userAadhaar).toBe('XXXXXXXX9012');
      expect(JSON.stringify(verifyRes.body)).not.toContain('123456789012');

      // Same user cannot re-verify / swap Aadhaar
      const reverify = await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${user1.token}`)
        .send({ userAadhaar: '999999999999' });
      expect(reverify.status).toBe(409);

      // Different user cannot claim an already-used Aadhaar
      const dupRes = await request(app)
        .post('/profile/verify-aadhaar')
        .set('Authorization', `Bearer ${user2.token}`)
        .send({ userAadhaar: '123456789012' });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.message).toBe('Aadhaar already exists');
    });
  });

  describe('DELETE /profile/deactivate', () => {
    it('deactivates user, soft-deletes owned items, rejects pending owner & borrower requests, and blocks JWT', async () => {
      const owner = await registerAndLogin(userPayload);
      const counterparty = await registerAndLogin(otherUserPayload);

      const ownerItem = await createSampleItem(owner.userId);
      const otherItem = await createSampleItem(counterparty.userId, { itemName: 'Tent' });

      const pendingAsOwner = await createSampleTransaction({
        item: ownerItem,
        borrowerId: counterparty.userId,
        ownerId: owner.userId,
        rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
      });

      const pendingAsBorrower = await createSampleTransaction({
        item: otherItem,
        borrowerId: owner.userId,
        ownerId: counterparty.userId,
        rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
      });

      const res = await request(app)
        .delete('/profile/deactivate')
        .set('Authorization', `Bearer ${owner.token}`);
      expect(res.status).toBe(204);

      const dbOwner = await User.findById(owner.userId);
      expect(dbOwner.accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);

      const dbOwnerItem = await Item.findById(ownerItem._id);
      expect(dbOwnerItem.status).toBe(ITEM_STATUS.DELETED);
      expect(dbOwnerItem.ownerSnapshot.accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);

      const dbPendingOwnerTx = await Transaction.findById(pendingAsOwner._id);
      expect(dbPendingOwnerTx.rentalStatus).toBe(RENTAL_STATUS.REJECTED);
      expect(dbPendingOwnerTx.cancellationReason).toBe(CANCELLATION_REASON.ACCOUNT_DEACTIVATED);

      const dbPendingBorrowerTx = await Transaction.findById(pendingAsBorrower._id);
      expect(dbPendingBorrowerTx.rentalStatus).toBe(RENTAL_STATUS.REJECTED);
      expect(dbPendingBorrowerTx.cancellationReason).toBe(CANCELLATION_REASON.ACCOUNT_DEACTIVATED);

      // Subsequent JWT use is immediately blocked with 403
      const profileAfter = await request(app)
        .get('/profile')
        .set('Authorization', `Bearer ${owner.token}`);
      expect(profileAfter.status).toBe(403);
      expect(profileAfter.body.message).toBe('Account is deactivated');
    });

    it.each([RENTAL_STATUS.APPROVED, RENTAL_STATUS.ACTIVE, RENTAL_STATUS.RETURNED])(
      'blocks deactivation with 409 and rolls back when user has %s rental (owner or borrower)',
      async (blockingStatus) => {
        const owner = await registerAndLogin(userPayload);
        const borrower = await registerAndLogin(otherUserPayload);
        const item = await createSampleItem(owner.userId, {
          itemQuantity: 1,
          outstandingQuantity: 1,
        });

        await createSampleTransaction({
          item,
          borrowerId: borrower.userId,
          ownerId: owner.userId,
          rentalStatus: blockingStatus,
          quantity: 1,
        });

        // Also create an unrelated PENDING_APPROVAL tx to prove rollback preserves it too
        const ownerSpareItem = await createSampleItem(owner.userId, { itemName: 'Spare Mic' });
        const pendingTx = await createSampleTransaction({
          item: ownerSpareItem,
          borrowerId: borrower.userId,
          ownerId: owner.userId,
          rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
          quantity: 1,
        });

        // Owner blocked
        const ownerRes = await request(app)
          .delete('/profile/deactivate')
          .set('Authorization', `Bearer ${owner.token}`);
        expect(ownerRes.status).toBe(409);

        // Verify full rollback: owner ACTIVE, items AVAILABLE, pending tx still PENDING_APPROVAL
        expect((await User.findById(owner.userId)).accountStatus).toBe(USER_ACCOUNT_STATUS.ACTIVE);
        expect((await Item.findById(item._id)).status).toBe(ITEM_STATUS.AVAILABLE);
        expect((await Item.findById(ownerSpareItem._id)).status).toBe(ITEM_STATUS.AVAILABLE);
        expect((await Transaction.findById(pendingTx._id)).rentalStatus).toBe(
          RENTAL_STATUS.PENDING_APPROVAL
        );

        // Borrower also blocked and rolled back
        const borrowerRes = await request(app)
          .delete('/profile/deactivate')
          .set('Authorization', `Bearer ${borrower.token}`);
        expect(borrowerRes.status).toBe(409);
        expect((await User.findById(borrower.userId)).accountStatus).toBe(
          USER_ACCOUNT_STATUS.ACTIVE
        );
        expect((await Transaction.findById(pendingTx._id)).rentalStatus).toBe(
          RENTAL_STATUS.PENDING_APPROVAL
        );
      }
    );

    it('rejects deactivation with 409 and rolls back if item has non-zero outstandingQuantity without blocking tx', async () => {
      const owner = await registerAndLogin(userPayload);
      const item = await createSampleItem(owner.userId, {
        itemQuantity: 1,
        outstandingQuantity: 1, // Corrupt orphan state: no APPROVED/ACTIVE/RETURNED tx exists
      });

      const res = await request(app)
        .delete('/profile/deactivate')
        .set('Authorization', `Bearer ${owner.token}`);

      expect(res.status).toBe(409);
      expect(res.body.message).toContain('outstandingQuantity');
      expect((await User.findById(owner.userId)).accountStatus).toBe(USER_ACCOUNT_STATUS.ACTIVE);
      expect((await Item.findById(item._id)).status).toBe(ITEM_STATUS.AVAILABLE);
    });

    it('captures newly created concurrent Item when deactivation retries inside withTransaction', async () => {
      const owner = await registerAndLogin(userPayload);
      await User.updateOne(
        { _id: owner.userId },
        { $set: { verificationStatus: AADHAAR_STATUS.VERIFIED } }
      );

      const barrier = createBarrier();
      let armed = true;

      const deactivatePromise = deactivateUserAccount(owner.userId, {
        beforeFirstCoordinationWrite: async () => {
          if (armed) {
            armed = false;
            barrier.notifyReached();
            await barrier.wait();
          }
        },
      });

      await barrier.waitForReached();

      // Simulate concurrent addItem committing first (locks active User then inserts new Item)
      const addSession = await mongoose.startSession();
      let concurrentItemId;
      try {
        await addSession.withTransaction(async () => {
          const lockedOwner = await User.findOneAndUpdate(
            {
              _id: owner.userId,
              accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
              verificationStatus: AADHAAR_STATUS.VERIFIED,
            },
            { $inc: { rentalRequestVersion: 1 } },
            { session: addSession, new: true }
          );
          expect(lockedOwner).not.toBeNull();

          const [created] = await Item.create(
            [
              {
                itemName: 'Concurrent Drone',
                owner: owner.userId,
                ownerSnapshot: {
                  ownerName: lockedOwner.userFullName,
                  userCity: lockedOwner.userCity,
                  userState: lockedOwner.userState,
                  userPincode: lockedOwner.userPincode,
                  accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
                },
                status: ITEM_STATUS.AVAILABLE,
                itemQuantity: 1,
                outstandingQuantity: 0,
                pricePerDayPaise: 100000,
                securityDepositPaise: 500000,
              },
            ],
            { session: addSession }
          );
          concurrentItemId = created._id;
        });
      } finally {
        await addSession.endSession();
      }

      barrier.release();
      await deactivatePromise;

      const dbOwner = await User.findById(owner.userId);
      const dbConcurrentItem = await Item.findById(concurrentItemId);
      expect(dbOwner.accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);
      expect(dbConcurrentItem.status).toBe(ITEM_STATUS.DELETED);
      expect(dbConcurrentItem.ownerSnapshot.accountStatus).toBe(USER_ACCOUNT_STATUS.DELETED);
    });
  });
});
