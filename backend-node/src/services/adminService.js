import mongoose from 'mongoose';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError.js';
import { ITEM_STATUS, Item } from '../models/Item.js';
import { Review } from '../models/Review.js';
import { CANCELLATION_REASON, RENTAL_STATUS, Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';
import { deactivateUserAccount } from './userService.js';
import {
  toItemDisplayResponseDto,
  toProfileInfoDto,
  toReviewDto,
  toTransactionDto,
} from '../utils/dtoMapper.js';

function assertValidObjectId(id, paramName = 'itemId') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BadRequestError(
      `The parameter '${paramName}' should be of type ObjectId`,
      'Invalid Parameter Type'
    );
  }
}

export async function getAdminStats() {
  const [totalUsers, totalItems, totalTransactions] = await Promise.all([
    User.countDocuments({}),
    Item.countDocuments({}),
    Transaction.countDocuments({}),
  ]);

  return {
    totalUsers,
    totalItems,
    totalTransactions,
  };
}

export async function getAllAdminUsers() {
  const users = await User.find({}).select('+userAadhaar').sort({ createdAt: -1 });
  return users.map((user) => toProfileInfoDto(user, { includeAccountStatus: true }));
}

export async function adminDeactivateUser(adminActorId, targetUserId, hooks = {}) {
  assertValidObjectId(targetUserId, 'userId');

  if (adminActorId && targetUserId.toString() === adminActorId.toString()) {
    throw new ConflictError('Admins cannot deactivate their own account.');
  }

  await deactivateUserAccount(targetUserId, hooks, { disallowAdminRole: true });
}

export async function getAllAdminItems() {
  const items = await Item.find({})
    .populate('categorySet')
    .populate('owner')
    .sort({ createdAt: -1 });

  return items.map((item) => toItemDisplayResponseDto(item, { ownerPhoneNumber: null }));
}

export async function getAllAdminTransactions() {
  const txs = await Transaction.find({})
    .populate('item')
    .sort({ transactionTimeMs: -1, createdAt: -1 });

  return txs.map(toTransactionDto);
}

export async function getAllAdminReviews() {
  const reviews = await Review.find({})
    .populate('reviewer')
    .sort({ createdAt: -1 });

  return reviews.map(toReviewDto);
}

export async function adminDeleteReview(reviewId) {
  assertValidObjectId(reviewId, 'reviewId');

  const deleted = await Review.findByIdAndDelete(reviewId);
  if (!deleted) {
    throw new NotFoundError('Review not found');
  }
}

/**
 * Admin soft-delete for an item inside a transaction (Item -> Transaction lock order).
 * Blocks on APPROVED/ACTIVE/RETURNED rentals or non-zero outstandingQuantity,
 * and rejects PENDING_APPROVAL requests for the item.
 */
export async function adminDeleteItem(itemId, hooks = {}) {
  assertValidObjectId(itemId, 'itemId');

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      const lockedItem = await Item.findOneAndUpdate(
        { _id: itemId, status: { $ne: ITEM_STATUS.DELETED } },
        {
          $set: { status: ITEM_STATUS.DELETED },
          $inc: { bookingVersion: 1, wishlistVersion: 1 },
        },
        { session, new: true, runValidators: true }
      );

      if (!lockedItem) {
        const existing = await Item.findById(itemId).session(session);
        if (!existing) {
          throw new NotFoundError('Item not found');
        }
        throw new ConflictError('Item has already been deleted.');
      }

      const blockingTx = await Transaction.findOne({
        item: itemId,
        rentalStatus: {
          $in: [RENTAL_STATUS.APPROVED, RENTAL_STATUS.ACTIVE, RENTAL_STATUS.RETURNED],
        },
      }).session(session);

      if (blockingTx) {
        throw new ConflictError('Cannot delete item: It is currently active in a rental session.');
      }

      if (lockedItem.outstandingQuantity > 0) {
        throw new ConflictError(
          'Inventory state inconsistency detected: item has non-zero outstandingQuantity without active rental records.'
        );
      }

      await Transaction.updateMany(
        {
          item: itemId,
          rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
        },
        {
          $set: {
            rentalStatus: RENTAL_STATUS.REJECTED,
            cancellationReason: CANCELLATION_REASON.OWNER_REJECTED,
          },
        },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
}
