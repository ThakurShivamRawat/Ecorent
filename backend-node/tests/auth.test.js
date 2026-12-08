import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { parseDateOnly } from '../src/utils/dateTime.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase, TEST_ENV } from './setup/testDb.js';

describe('Milestone 1: Authentication, Authorization & React Contract Tests', () => {
  let app;

  const validCustomerPayload = {
    userFullName: 'Priya Sharma',
    userPassword: 'Password@123',
    phoneNumber: '9876543210',
    userDob: '1998-05-14',
    userCity: 'Indore',
    userState: 'Madhya Pradesh',
    userPincode: '452010',
  };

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

  describe('Health & CORS', () => {
    it('allows configured frontend origins and rejects disallowed origins', async () => {
      const resAllowed = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:5173');
      expect(resAllowed.status).toBe(200);
      expect(resAllowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

      const resAdminAllowed = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:5174');
      expect(resAdminAllowed.status).toBe(200);
      expect(resAdminAllowed.headers['access-control-allow-origin']).toBe('http://localhost:5174');

      const resBlocked = await request(app)
        .get('/health')
        .set('Origin', 'http://evil.example.com');
      expect(resBlocked.status).toBe(403);
    });
  });

  describe('POST /register', () => {
    it('creates a user, hashes password, forces ROLE_USER, and never returns userPassword', async () => {
      const res = await request(app)
        .post('/register')
        .send({
          ...validCustomerPayload,
          role: 'ROLE_ADMIN',
          verificationStatus: 'VERIFIED',
          accountStatus: 'DELETED',
        });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        userId: expect.any(String),
        userFullName: 'Priya Sharma',
        phoneNumber: '9876543210',
        userDob: '1998-05-14',
        userCity: 'Indore',
        userState: 'Madhya Pradesh',
        userPincode: '452010',
        verificationStatus: 'NOT_VERIFIED',
      });
      expect(res.body.userPassword).toBeUndefined();
      expect(res.body.password).toBeUndefined();

      const saved = await User.findById(res.body.userId).select('+userPassword');
      expect(saved.role).toBe(USER_ROLES.USER);
      expect(saved.accountStatus).toBe(USER_ACCOUNT_STATUS.ACTIVE);
      expect(saved.userPassword).not.toBe(validCustomerPayload.userPassword);
      expect(await bcrypt.compare(validCustomerPayload.userPassword, saved.userPassword)).toBe(true);
    });

    it('returns 409 Conflict when registering a duplicate phoneNumber', async () => {
      await request(app).post('/register').send(validCustomerPayload);
      const dupRes = await request(app).post('/register').send(validCustomerPayload);

      expect(dupRes.status).toBe(409);
      expect(dupRes.body).toMatchObject({
        status: 409,
        error: 'Data Integrity Violation',
        message: 'Phone number already exists',
        path: '/register',
      });
    });

    it('returns 400 with fieldErrors on invalid phone, password, pincode, or userDob', async () => {
      const res = await request(app).post('/register').send({
        userFullName: '',
        userPassword: 'weak',
        phoneNumber: '12345',
        userDob: '2026-02-30',
        userCity: 'Indore',
        userState: 'MP',
        userPincode: '4520',
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        status: 400,
        error: 'Validation Error',
        path: '/register',
      });
      expect(res.body.fieldErrors).toHaveProperty('userFullName');
      expect(res.body.fieldErrors).toHaveProperty('userPassword');
      expect(res.body.fieldErrors).toHaveProperty('phoneNumber');
      expect(res.body.fieldErrors).toHaveProperty('userDob');
      expect(res.body.fieldErrors).toHaveProperty('userPincode');
    });

    it('rejects Date.UTC 0-99 years, leap-year mistakes, and future dates in APP_TIMEZONE cleanly', () => {
      expect(parseDateOnly('0050-01-01', { timeZone: 'Asia/Kolkata' }).valid).toBe(false);
      expect(parseDateOnly('2099-01-01', { timeZone: 'Asia/Kolkata' }).valid).toBe(false);
      expect(parseDateOnly('2026-02-29', { timeZone: 'Asia/Kolkata' }).valid).toBe(false);
      expect(parseDateOnly('2024-02-29', { timeZone: 'Asia/Kolkata' })).toEqual({
        valid: true,
        value: '2024-02-29',
      });
      expect(parseDateOnly('1998-05-14', { timeZone: 'UTC' })).toEqual({
        valid: true,
        value: '1998-05-14',
      });

      // Boundary: 2026-12-06T20:00:00Z is Dec 6 in UTC, but Dec 7 in Asia/Kolkata (+05:30)
      const boundaryMs = Date.UTC(2026, 11, 6, 20, 0, 0);
      expect(parseDateOnly('2026-12-07', { timeZone: 'Asia/Kolkata', nowMs: boundaryMs }).valid).toBe(
        true
      );
      expect(parseDateOnly('2026-12-07', { timeZone: 'UTC', nowMs: boundaryMs }).valid).toBe(false);
    });

    it('rejects same-year future DOB on POST /register', async () => {
      const tomorrowMs = Date.now() + 2 * 86_400_000;
      const futureDate = new Date(tomorrowMs).toISOString().slice(0, 10);
      const res = await request(app)
        .post('/register')
        .send({ ...validCustomerPayload, userDob: futureDate });

      expect(res.status).toBe(400);
      expect(res.body.fieldErrors).toHaveProperty('userDob');
    });
  });

  describe('POST /login', () => {
    beforeEach(async () => {
      await request(app).post('/register').send(validCustomerPayload);
    });

    it('logs in active customer and returns HS256 JWT with 24h expiry', async () => {
      const res = await request(app).post('/login').send({
        phoneNumber: validCustomerPayload.phoneNumber,
        userPassword: validCustomerPayload.userPassword,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        status: true,
        message: 'Login successful',
        token: expect.any(String),
      });

      const decoded = jwt.verify(res.body.token, TEST_ENV.jwtSecret, { algorithms: ['HS256'] });
      expect(decoded.sub).toBeTruthy();
      expect(decoded.exp - decoded.iat).toBe(86400);
    });

    it('returns 401 on wrong password or unknown phone', async () => {
      const wrongPw = await request(app).post('/login').send({
        phoneNumber: validCustomerPayload.phoneNumber,
        userPassword: 'WrongPassword@1',
      });
      expect(wrongPw.status).toBe(401);

      const unknownPhone = await request(app).post('/login').send({
        phoneNumber: '9999999999',
        userPassword: validCustomerPayload.userPassword,
      });
      expect(unknownPhone.status).toBe(401);

      const badLoginPayload = await request(app).post('/login').send({
        phoneNumber: '123',
        userPassword: 'bad',
      });
      expect(badLoginPayload.status).toBe(400);
      expect(badLoginPayload.body.fieldErrors).toHaveProperty('phoneNumber');
      expect(badLoginPayload.body.fieldErrors).toHaveProperty('userPassword');
    });

    it('blocks DELETED account login with 403 only after valid password check', async () => {
      await User.updateOne(
        { phoneNumber: validCustomerPayload.phoneNumber },
        { $set: { accountStatus: USER_ACCOUNT_STATUS.DELETED } }
      );

      const wrongPw = await request(app).post('/login').send({
        phoneNumber: validCustomerPayload.phoneNumber,
        userPassword: 'WrongPassword@1',
      });
      expect(wrongPw.status).toBe(401);

      const rightPw = await request(app).post('/login').send({
        phoneNumber: validCustomerPayload.phoneNumber,
        userPassword: validCustomerPayload.userPassword,
      });
      expect(rightPw.status).toBe(403);
      expect(rightPw.body.message).toContain('deactivated');
    });
  });

  describe('POST /admin/login', () => {
    let adminUser;
    let regularUser;

    beforeEach(async () => {
      const adminHash = await bcrypt.hash('AdminPass@123', 10);
      adminUser = await User.create({
        userFullName: 'EcoRent Admin',
        userPassword: adminHash,
        phoneNumber: '9111111111',
        userDob: '1990-01-01',
        userCity: 'Indore',
        userState: 'MP',
        userPincode: '452010',
        role: USER_ROLES.ADMIN,
        accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
      });

      const userRes = await request(app).post('/register').send(validCustomerPayload);
      regularUser = await User.findById(userRes.body.userId);
    });

    it('authenticates ROLE_ADMIN via ObjectId or phoneNumber', async () => {
      const byId = await request(app).post('/admin/login').send({
        adminId: adminUser._id.toString(),
        password: 'AdminPass@123',
      });
      expect(byId.status).toBe(200);
      expect(byId.body).toEqual({
        status: true,
        message: 'Admin Login Successful',
        token: expect.any(String),
      });

      const byPhone = await request(app).post('/admin/login').send({
        adminId: adminUser.phoneNumber,
        password: 'AdminPass@123',
      });
      expect(byPhone.status).toBe(200);
      expect(byPhone.body.token).toEqual(expect.any(String));
    });

    it('blocks ROLE_USER from logging into /admin/login with 403 Forbidden', async () => {
      const res = await request(app).post('/admin/login').send({
        adminId: regularUser.phoneNumber,
        password: validCustomerPayload.userPassword,
      });

      expect(res.status).toBe(403);
      expect(res.body.token).toBeUndefined();
      expect(res.body.message).toContain('Administrator');
    });

    it('blocks DELETED admin and rejects wrong password with 401', async () => {
      const badPw = await request(app).post('/admin/login').send({
        adminId: adminUser._id.toString(),
        password: 'WrongPassword',
      });
      expect(badPw.status).toBe(401);

      await User.updateOne({ _id: adminUser._id }, { $set: { accountStatus: 'DELETED' } });
      const deletedAdmin = await request(app).post('/admin/login').send({
        adminId: adminUser._id.toString(),
        password: 'AdminPass@123',
      });
      expect(deletedAdmin.status).toBe(403);

      const badAdminPayload = await request(app).post('/admin/login').send({
        adminId: '',
        password: '',
      });
      expect(badAdminPayload.status).toBe(400);
      expect(badAdminPayload.body.fieldErrors).toHaveProperty('adminId');
      expect(badAdminPayload.body.fieldErrors).toHaveProperty('password');
    });
  });

  describe('Auth Middleware (authenticateJWT, optionalAuth, requireAdmin)', () => {
    function buildProtectedProbeApp() {
      const probe = express();
      const { authenticateJWT, optionalAuth, requireAdmin } = createAuthMiddleware(TEST_ENV);

      probe.get('/protected', authenticateJWT, (req, res) => {
        res.json({
          userId: req.user._id.toString(),
          role: req.user.role,
          hasPasswordField: req.user.userPassword !== undefined,
          hasAadhaarField: req.user.userAadhaar !== undefined,
        });
      });
      probe.get('/admin-only', authenticateJWT, requireAdmin, (_req, res) => {
        res.json({ ok: true });
      });
      probe.get('/optional', optionalAuth, (req, res) => {
        res.json({ authenticated: Boolean(req.user) });
      });
      probe.use(errorHandler);
      return probe;
    }

    it('enforces 401 on missing/bad/expired JWT and 403 on deactivated user or non-admin', async () => {
      const probe = buildProtectedProbeApp();

      const regRes = await request(app).post('/register').send(validCustomerPayload);
      const loginRes = await request(app).post('/login').send({
        phoneNumber: validCustomerPayload.phoneNumber,
        userPassword: validCustomerPayload.userPassword,
      });
      const userToken = loginRes.body.token;

      // Missing token -> 401
      expect((await request(probe).get('/protected')).status).toBe(401);
      // Bad token -> 401
      expect(
        (await request(probe).get('/protected').set('Authorization', 'Bearer invalid.jwt.token')).status
      ).toBe(401);
      // Expired token -> 401
      const expired = jwt.sign({}, TEST_ENV.jwtSecret, {
        subject: regRes.body.userId,
        expiresIn: -10,
      });
      expect(
        (await request(probe).get('/protected').set('Authorization', `Bearer ${expired}`)).status
      ).toBe(401);

      // Valid customer token -> 200 without sensitive fields
      const okRes = await request(probe)
        .get('/protected')
        .set('Authorization', `Bearer ${userToken}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body).toEqual({
        userId: regRes.body.userId,
        role: 'ROLE_USER',
        hasPasswordField: false,
        hasAadhaarField: false,
      });

      // Customer hitting admin route -> 403
      expect(
        (await request(probe).get('/admin-only').set('Authorization', `Bearer ${userToken}`)).status
      ).toBe(403);

      // Optional auth without token -> 200 authenticated=false; with token -> authenticated=true
      expect((await request(probe).get('/optional')).body).toEqual({ authenticated: false });
      expect(
        (await request(probe).get('/optional').set('Authorization', `Bearer ${userToken}`)).body
      ).toEqual({ authenticated: true });

      // Live deactivation immediately invalidates existing JWT with 403
      await User.updateOne(
        { _id: regRes.body.userId },
        { $set: { accountStatus: USER_ACCOUNT_STATUS.DELETED } }
      );
      const deactivatedRes = await request(probe)
        .get('/protected')
        .set('Authorization', `Bearer ${userToken}`);
      expect(deactivatedRes.status).toBe(403);
      expect(deactivatedRes.body.message).toBe('Account is deactivated');
    });
  });
});
