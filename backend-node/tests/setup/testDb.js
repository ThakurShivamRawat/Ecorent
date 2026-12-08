import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase, ensureAndVerifyIndexes } from '../../src/config/db.js';

let replSet;

export const TEST_ENV = Object.freeze({
  nodeEnv: 'test',
  port: 8080,
  appTimezone: 'Asia/Kolkata',
  mongoUri: 'mongodb://127.0.0.1:27017/ecorent_test',
  jwtSecret: 'test_jwt_secret_key_at_least_32_characters_long_123456',
  jwtExpiresIn: '24h',
  allowedOrigins: [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:3000',
    'http://localhost:3001',
  ],
  cloudinaryCloudName: 'ecorent_test_cloud',
  cloudinaryApiKey: 'test_cloudinary_key_123',
  cloudinaryApiSecret: 'test_cloudinary_secret_never_exposed',
});

export async function startTestDatabase() {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = replSet.getUri('ecorent_test');
  await connectDatabase(uri);
  await ensureAndVerifyIndexes();
  return uri;
}

export async function clearTestDatabase() {
  const collections = mongoose.connection.collections;
  for (const collection of Object.values(collections)) {
    await collection.deleteMany({});
  }
}

export async function stopTestDatabase() {
  await disconnectDatabase();
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
