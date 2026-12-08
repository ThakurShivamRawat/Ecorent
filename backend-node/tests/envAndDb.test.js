import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ensureAndVerifyIndexes, verifyRequiredIndexes } from '../src/config/db.js';
import { loadAndValidateEnv } from '../src/config/env.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';
import { User } from '../src/models/User.js';
import { RENTAL_STATUS, Transaction } from '../src/models/Transaction.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './setup/testDb.js';

describe('Milestone 1: Environment, Indexes, and Error Handler', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe('loadAndValidateEnv', () => {
    const validRaw = {
      MONGODB_URI: 'mongodb://127.0.0.1:27017/ecorent?replicaSet=rs0',
      JWT_SECRET: 'a_very_secure_256_bit_secret_key_for_testing_only_1234',
    };

    it('loads defaults cleanly when required variables are valid', () => {
      const env = loadAndValidateEnv(validRaw);
      expect(env.port).toBe(8080);
      expect(env.appTimezone).toBe('Asia/Kolkata');
      expect(env.jwtExpiresIn).toBe('24h');
      expect(env.allowedOrigins).toEqual([
        'http://localhost:5173',
        'http://localhost:5174',
        'http://localhost:3000',
        'http://localhost:3001',
      ]);
    });

    it('rejects missing or invalid MONGODB_URI', () => {
      expect(() =>
        loadAndValidateEnv({ ...validRaw, MONGODB_URI: 'postgresql://localhost:5432/ecorent' })
      ).toThrow(/MONGODB_URI/);
    });

    it('rejects empty, short, low-entropy, known placeholder, and .env.example JWT_SECRET values', () => {
      expect(() => loadAndValidateEnv({ ...validRaw, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
      expect(() => loadAndValidateEnv({ ...validRaw, JWT_SECRET: '   '.repeat(12) })).toThrow(
        /JWT_SECRET/
      );
      expect(() => loadAndValidateEnv({ ...validRaw, JWT_SECRET: 'too_short' })).toThrow(
        /JWT_SECRET/
      );
      expect(() =>
        loadAndValidateEnv({
          ...validRaw,
          JWT_SECRET: 'replace_with_a_strong_256_bit_secret_key_for_local_dev_only_123456',
        })
      ).toThrow(/JWT_SECRET/);
      expect(() =>
        loadAndValidateEnv({ ...validRaw, JWT_SECRET: 'CHANGE_ME_DEFAULT_JWT_SECRET_PLACEHOLDER_1234' })
      ).toThrow(/JWT_SECRET/);
      expect(() =>
        loadAndValidateEnv({ ...validRaw, JWT_SECRET: 'default_jwt_secret_key_do_not_use_in_prod_1234' })
      ).toThrow(/JWT_SECRET/);
      expect(() => loadAndValidateEnv({ ...validRaw, JWT_SECRET: 'x'.repeat(64) })).toThrow(
        /JWT_SECRET/
      );

      // Verify .env.example cannot accidentally pass validation as-is
      const examplePath = path.resolve(process.cwd(), '.env.example');
      const parsedExample = dotenv.parse(fs.readFileSync(examplePath, 'utf8'));
      expect(() => loadAndValidateEnv(parsedExample)).toThrow(/JWT_SECRET/);

      // Verify a real cryptographically random 256-bit hex secret passes
      const generatedSecret = crypto.randomBytes(32).toString('hex');
      const okEnv = loadAndValidateEnv({ ...validRaw, JWT_SECRET: generatedSecret });
      expect(okEnv.jwtSecret).toBe(generatedSecret);
    });

    it('rejects invalid APP_TIMEZONE and PORT', () => {
      expect(() =>
        loadAndValidateEnv({ ...validRaw, APP_TIMEZONE: 'Mars/Olympus', PORT: '99999' })
      ).toThrow(/APP_TIMEZONE/);
    });
  });

  describe('User Indexes & Startup Verification', () => {
    it('verifies unique phoneNumber and partial unique userAadhaar indexes exist', async () => {
      await expect(ensureAndVerifyIndexes()).resolves.toBeUndefined();

      const indexes = await User.collection.indexes();
      const phoneIdx = indexes.find((idx) => idx.key?.phoneNumber === 1 && idx.unique === true);
      const aadhaarIdx = indexes.find(
        (idx) =>
          idx.key?.userAadhaar === 1 &&
          idx.unique === true &&
          idx.partialFilterExpression?.userAadhaar?.$type === 'string'
      );

      expect(phoneIdx).toBeDefined();
      expect(aadhaarIdx).toBeDefined();

      const txIndexes = await Transaction.collection.indexes();
      const activeRentalIdx = txIndexes.find(
        (idx) =>
          idx.key?.borrower === 1 &&
          idx.key?.item === 1 &&
          idx.unique === true &&
          idx.partialFilterExpression?.rentalStatus?.$in?.length === 4 &&
          idx.partialFilterExpression.rentalStatus.$in.includes(RENTAL_STATUS.PENDING_APPROVAL) &&
          idx.partialFilterExpression.rentalStatus.$in.includes(RENTAL_STATUS.RETURNED)
      );
      expect(activeRentalIdx).toBeDefined();
    });

    it('allows multiple users without userAadhaar while rejecting duplicate verified Aadhaar strings', async () => {
      await User.create({
        userFullName: 'User One',
        userPassword: 'hashed_password_1',
        userDob: '1998-01-15',
        userCity: 'Indore',
        userState: 'Madhya Pradesh',
        userPincode: '452010',
        phoneNumber: '9876543210',
      });

      await User.create({
        userFullName: 'User Two',
        userPassword: 'hashed_password_2',
        userDob: '1999-03-20',
        userCity: 'Bhopal',
        userState: 'Madhya Pradesh',
        userPincode: '462001',
        phoneNumber: '9876543211',
      });

      await User.create({
        userFullName: 'User Three',
        userPassword: 'hashed_password_3',
        userDob: '1997-07-07',
        userCity: 'Pune',
        userState: 'Maharashtra',
        userPincode: '411001',
        phoneNumber: '9876543212',
        userAadhaar: '123456789012',
      });

      await expect(
        User.create({
          userFullName: 'User Four',
          userPassword: 'hashed_password_4',
          userDob: '1996-05-05',
          userCity: 'Mumbai',
          userState: 'Maharashtra',
          userPincode: '400001',
          phoneNumber: '9876543213',
          userAadhaar: '123456789012',
        })
      ).rejects.toMatchObject({ code: 11000 });
    });

    it('fails startup check if required unique or partial-unique index is missing or misconfigured', async () => {
      const validUserIdx = [
        { key: { phoneNumber: 1 }, unique: true },
        {
          key: { userAadhaar: 1 },
          unique: true,
          partialFilterExpression: { userAadhaar: { $type: 'string' } },
        },
      ];
      const validTxIdx = [
        {
          key: { borrower: 1, item: 1 },
          unique: true,
          partialFilterExpression: {
            rentalStatus: {
              $in: ['PENDING_APPROVAL', 'APPROVED', 'ACTIVE', 'RETURNED'],
            },
          },
        },
      ];
      const validCatIdx = [
        {
          key: { categoryName: 1 },
          unique: true,
          collation: { locale: 'en', strength: 2 },
        },
      ];
      const validReviewIdx = [{ key: { reviewer: 1, transaction: 1 }, unique: true }];
      const validWishlistIdx = [{ key: { user: 1, item: 1 }, unique: true }];

      expect(() =>
        verifyRequiredIndexes({
          userIndexes: [validUserIdx[1]],
          categoryIndexes: validCatIdx,
          txIndexes: validTxIdx,
          reviewIndexes: validReviewIdx,
          wishlistIndexes: validWishlistIdx,
        })
      ).toThrow(/phoneNumber/);

      expect(() =>
        verifyRequiredIndexes({
          userIndexes: [validUserIdx[0]],
          categoryIndexes: validCatIdx,
          txIndexes: validTxIdx,
          reviewIndexes: validReviewIdx,
          wishlistIndexes: validWishlistIdx,
        })
      ).toThrow(/userAadhaar/);

      expect(() =>
        verifyRequiredIndexes({
          userIndexes: validUserIdx,
          categoryIndexes: [],
          txIndexes: validTxIdx,
          reviewIndexes: validReviewIdx,
          wishlistIndexes: validWishlistIdx,
        })
      ).toThrow(/categoryName/);

      expect(() =>
        verifyRequiredIndexes({
          userIndexes: validUserIdx,
          categoryIndexes: validCatIdx,
          txIndexes: [],
          reviewIndexes: validReviewIdx,
          wishlistIndexes: validWishlistIdx,
        })
      ).toThrow(/\(borrower, item\)/);

      expect(() =>
        verifyRequiredIndexes({
          userIndexes: validUserIdx,
          categoryIndexes: validCatIdx,
          txIndexes: validTxIdx,
          reviewIndexes: [],
          wishlistIndexes: validWishlistIdx,
        })
      ).toThrow(/\(reviewer, transaction\)/);

      expect(() =>
        verifyRequiredIndexes({
          userIndexes: validUserIdx,
          categoryIndexes: validCatIdx,
          txIndexes: validTxIdx,
          reviewIndexes: validReviewIdx,
          wishlistIndexes: [],
        })
      ).toThrow(/\(user, item\)/);

      // Dropping and recreating with createIndexes restores cleanly
      await User.collection.dropIndex('phoneNumber_1');
      await ensureAndVerifyIndexes();
      const indexesAfter = await User.collection.indexes();
      expect(indexesAfter.find((i) => i.key?.phoneNumber === 1 && i.unique === true)).toBeDefined();
    });
  });

  describe('Centralized Error Handler', () => {
    function buildErrorApp() {
      const app = express();
      app.use(express.json());
      app.get('/cast/:id', async (req, _res, next) => {
        try {
          await User.findById(req.params.id);
        } catch (err) {
          next(err);
        }
      });
      app.get('/boom', () => {
        throw new Error('Sensitive internal DB failure detail');
      });
      app.post('/json', (req, res) => res.json(req.body));
      app.use(notFoundHandler);
      app.use(errorHandler);
      return app;
    }

    it('formats 404, 400 malformed JSON, 400 CastError, and sanitized 500 responses', async () => {
      const app = buildErrorApp();

      const res404 = await request(app).get('/does-not-exist');
      expect(res404.status).toBe(404);
      expect(res404.body).toMatchObject({
        status: 404,
        error: 'Not Found',
        message: 'The endpoint you are looking for does not exist.',
        path: '/does-not-exist',
      });

      const resCast = await request(app).get('/cast/not-an-objectid');
      expect(resCast.status).toBe(400);
      expect(resCast.body).toMatchObject({
        status: 400,
        error: 'Invalid Parameter Type',
        path: '/cast/not-an-objectid',
      });

      const resJson = await request(app)
        .post('/json')
        .set('Content-Type', 'application/json')
        .send('{invalid-json');
      expect(resJson.status).toBe(400);
      expect(resJson.body.status).toBe(400);

      const res500 = await request(app).get('/boom');
      expect(res500.status).toBe(500);
      expect(res500.body.message).not.toContain('Sensitive internal');
    });
  });
});
