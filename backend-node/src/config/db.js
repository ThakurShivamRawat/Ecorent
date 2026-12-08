import mongoose from 'mongoose';
import { Category } from '../models/Category.js';
import { Item } from '../models/Item.js';
import { Review } from '../models/Review.js';
import { RENTAL_STATUS, Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';
import { Wishlist } from '../models/Wishlist.js';

const EXPECTED_TX_PARTIAL_STATUSES = [
  RENTAL_STATUS.PENDING_APPROVAL,
  RENTAL_STATUS.APPROVED,
  RENTAL_STATUS.ACTIVE,
  RENTAL_STATUS.RETURNED,
];

export async function connectDatabase(mongoUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(mongoUri);
  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

function arraysEqual(a, b) {
  return Array.isArray(a) && a.length === b.length && a.every((val, i) => val === b[i]);
}

/**
 * Verifies required indexes from raw MongoDB index metadata and throws on any mismatch.
 */
export function verifyRequiredIndexes({
  userIndexes,
  txIndexes,
  categoryIndexes = [],
  reviewIndexes = [],
  wishlistIndexes = [],
}) {
  const phoneIdx = userIndexes.find(
    (idx) => idx.key?.phoneNumber === 1 && idx.unique === true
  );
  if (!phoneIdx) {
    throw new Error('Startup index verification failed: unique phoneNumber index missing on users.');
  }

  const aadhaarIdx = userIndexes.find(
    (idx) =>
      idx.key?.userAadhaar === 1 &&
      idx.unique === true &&
      idx.partialFilterExpression?.userAadhaar?.$type === 'string'
  );
  if (!aadhaarIdx) {
    throw new Error(
      'Startup index verification failed: partial unique userAadhaar index missing on users.'
    );
  }

  const categoryIdx = categoryIndexes.find(
    (idx) =>
      idx.key?.categoryName === 1 &&
      idx.unique === true &&
      idx.collation?.locale === 'en' &&
      idx.collation?.strength === 2
  );
  if (!categoryIdx) {
    throw new Error(
      'Startup index verification failed: case-insensitive unique categoryName index missing on categories.'
    );
  }

  const activeRentalIdx = txIndexes.find(
    (idx) =>
      idx.key?.borrower === 1 &&
      idx.key?.item === 1 &&
      idx.unique === true &&
      arraysEqual(idx.partialFilterExpression?.rentalStatus?.$in, EXPECTED_TX_PARTIAL_STATUSES)
  );
  if (!activeRentalIdx) {
    throw new Error(
      'Startup index verification failed: partial unique (borrower, item) index missing or mismatched on transactions.'
    );
  }

  const reviewUniqueIdx = reviewIndexes.find(
    (idx) => idx.key?.reviewer === 1 && idx.key?.transaction === 1 && idx.unique === true
  );
  if (!reviewUniqueIdx) {
    throw new Error(
      'Startup index verification failed: unique (reviewer, transaction) index missing on reviews.'
    );
  }

  const wishlistUniqueIdx = wishlistIndexes.find(
    (idx) => idx.key?.user === 1 && idx.key?.item === 1 && idx.unique === true
  );
  if (!wishlistUniqueIdx) {
    throw new Error(
      'Startup index verification failed: unique (user, item) index missing on wishlists.'
    );
  }
}

/**
 * Ensures required indexes exist using createIndexes() (never syncIndexes())
 * and explicitly verifies critical unique and partial-unique indexes before traffic starts.
 */
export async function ensureAndVerifyIndexes() {
  await Promise.all([
    User.createIndexes(),
    Category.createIndexes(),
    Item.createIndexes(),
    Transaction.createIndexes(),
    Review.createIndexes(),
    Wishlist.createIndexes(),
  ]);

  const [userIndexes, categoryIndexes, txIndexes, reviewIndexes, wishlistIndexes] =
    await Promise.all([
      User.collection.indexes(),
      Category.collection.indexes(),
      Transaction.collection.indexes(),
      Review.collection.indexes(),
      Wishlist.collection.indexes(),
    ]);

  verifyRequiredIndexes({
    userIndexes,
    categoryIndexes,
    txIndexes,
    reviewIndexes,
    wishlistIndexes,
  });
}
