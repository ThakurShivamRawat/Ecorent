import mongoose from 'mongoose';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../errors/AppError.js';
import { ITEM_STATUS, Item } from '../models/Item.js';
import { Review } from '../models/Review.js';
import { CANCELLATION_REASON, RENTAL_STATUS, Transaction } from '../models/Transaction.js';
import { USER_ACCOUNT_STATUS, User } from '../models/User.js';
import { toReviewDto } from '../utils/dtoMapper.js';

function assertValidObjectId(id, paramName = 'id') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BadRequestError(
      `The parameter '${paramName}' should be of type ObjectId`,
      'Invalid Parameter Type'
    );
  }
}

/**
 * Submits a review for a completed/returned rental transaction.
 * Enforces eligibility (RETURNED or CLOSED+COMPLETED), actor authorization (borrower or owner),
 * max 1 review per (reviewer, transaction) via unique index, and max 2 reviews per transaction.
 */
export async function submitReview(
  userId,
  { transactionId, itemId = null, rating, comment = '' },
  hooks = {}
) {
  const session = await mongoose.startSession();
  try {
    let createdReview = null;
    let reviewerDoc = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      const tx = await Transaction.findById(transactionId).session(session);
      if (!tx) {
        throw new NotFoundError('Transaction not found');
      }

      if (itemId && !tx.item.equals(itemId)) {
        throw new ConflictError('Transaction does not belong to the requested item.');
      }

      const isCompletedRental =
        tx.rentalStatus === RENTAL_STATUS.RETURNED ||
        (tx.rentalStatus === RENTAL_STATUS.CLOSED &&
          tx.cancellationReason === CANCELLATION_REASON.COMPLETED);

      if (!isCompletedRental) {
        throw new ConflictError(
          'You can only review a transaction after the item has been returned or completed.'
        );
      }

      const item = await Item.findById(tx.item).session(session);
      if (!item) {
        throw new NotFoundError('Item not found');
      }

      const isBorrower = tx.borrower.equals(userId);
      const isOwner = tx.owner.equals(userId);
      if (!isBorrower && !isOwner) {
        throw new ForbiddenError(
          'Unauthorized: Only the borrower or the owner involved in this transaction can leave a review.'
        );
      }

      reviewerDoc = await User.findOne({
        _id: userId,
        accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
      }).session(session);
      if (!reviewerDoc) {
        throw new ForbiddenError('Account is deactivated');
      }

      const existingForUser = await Review.findOne({
        reviewer: userId,
        transaction: transactionId,
      }).session(session);

      if (existingForUser) {
        throw new ConflictError('You have already submitted your review for this transaction.');
      }

      const existingCount = await Review.countDocuments({
        transaction: transactionId,
      }).session(session);
      if (existingCount >= 2) {
        throw new ConflictError('Maximum number of reviews reached for this transaction.');
      }

      if (hooks.beforeReviewInsert) {
        await hooks.beforeReviewInsert();
      }

      const [inserted] = await Review.create(
        [
          {
            rating,
            comment,
            reviewer: userId,
            item: tx.item,
            transaction: transactionId,
          },
        ],
        { session }
      );
      createdReview = inserted;
    });

    createdReview.reviewer = reviewerDoc;
    return toReviewDto(createdReview);
  } catch (err) {
    if (err?.code === 11000 || err?.cause?.code === 11000) {
      throw new ConflictError('You have already submitted your review for this transaction.');
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

/**
 * Public item reviews for ItemDetailPage.
 * Preserves exact Spring Boot ReviewService.getItemReviews visibility rule:
 * excludes reviews authored by the item's owner (only borrower reviews are listed).
 */
export async function getItemReviews(itemId) {
  assertValidObjectId(itemId, 'itemId');

  const item = await Item.findById(itemId).populate('owner');
  if (
    !item ||
    item.status === ITEM_STATUS.DELETED ||
    !item.owner ||
    item.owner.accountStatus === USER_ACCOUNT_STATUS.DELETED
  ) {
    throw new NotFoundError('Item not found');
  }

  const ownerId = item.owner._id || item.owner;
  const reviews = await Review.find({ item: itemId })
    .populate('reviewer')
    .sort({ createdAt: -1 });

  return reviews
    .filter((review) => {
      const reviewerId = review.reviewer?._id || review.reviewer;
      return reviewerId && !reviewerId.equals(ownerId);
    })
    .map(toReviewDto);
}

/**
 * Allows only the author of a review to delete their own review atomically.
 */
export async function deleteReview(userId, reviewId, hooks = {}) {
  assertValidObjectId(reviewId, 'reviewId');

  if (hooks.beforeDelete) {
    await hooks.beforeDelete();
  }

  const deleted = await Review.findOneAndDelete({
    _id: reviewId,
    reviewer: userId,
  });

  if (!deleted) {
    const existing = await Review.findById(reviewId);
    if (!existing) {
      throw new NotFoundError('Review not found');
    }
    if (!existing.reviewer.equals(userId)) {
      throw new ForbiddenError('Unauthorized: You can only delete your own reviews.');
    }
    throw new NotFoundError('Review not found');
  }
}
