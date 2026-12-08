import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../src/models/User.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase, TEST_ENV } from './setup/testDb.js';

describe('Module 4 Part D: Cloudinary Signed Upload Signatures', () => {
  let app;
  let customerToken;
  let adminToken;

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

    await request(app).post('/register').send({
      userFullName: 'Customer',
      userPassword: 'Password@123',
      phoneNumber: '9876543210',
      userDob: '1998-05-14',
      userCity: 'Indore',
      userState: 'MP',
      userPincode: '452010',
    });
    customerToken = (
      await request(app).post('/login').send({
        phoneNumber: '9876543210',
        userPassword: 'Password@123',
      })
    ).body.token;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('requires authentication on GET /api/images/signature', async () => {
    const res = await request(app).get('/api/images/signature');
    expect(res.status).toBe(401);
  });

  it('returns valid SHA-1 item signature for customer without exposing api_secret', async () => {
    const res = await request(app)
      .get('/api/images/signature')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      signature: expect.stringMatching(/^[a-f0-9]{40}$/),
      timestamp: expect.any(Number),
      api_key: TEST_ENV.cloudinaryApiKey,
      cloud_name: TEST_ENV.cloudinaryCloudName,
      folder: 'ecorent_items',
    });

    const expectedSig = crypto
      .createHash('sha1')
      .update(`folder=ecorent_items&timestamp=${res.body.timestamp}${TEST_ENV.cloudinaryApiSecret}`)
      .digest('hex');
    expect(res.body.signature).toBe(expectedSig);
    expect(JSON.stringify(res.body)).not.toContain(TEST_ENV.cloudinaryApiSecret);
    expect(res.body.api_secret).toBeUndefined();
  });

  it('allows ROLE_ADMIN to sign ecorent_categories and denies ROLE_USER with 403', async () => {
    const denied = await request(app)
      .get('/api/images/signature')
      .query({ folder: 'ecorent_categories' })
      .set('Authorization', `Bearer ${customerToken}`);
    expect(denied.status).toBe(403);

    const adminOk = await request(app)
      .get('/api/images/signature')
      .query({ folder: 'ecorent_categories' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminOk.status).toBe(200);
    expect(adminOk.body.folder).toBe('ecorent_categories');
    expect(JSON.stringify(adminOk.body)).not.toContain(TEST_ENV.cloudinaryApiSecret);
  });

  it('returns 400 Bad Request for invalid folder names', async () => {
    for (const badFolder of ['unknown_folder', '../escape', '']) {
      const res = await request(app)
        .get('/api/images/signature')
        .query({ folder: badFolder })
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Invalid target folder');
    }
  });
});
