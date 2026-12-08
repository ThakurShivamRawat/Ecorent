import mongoose from 'mongoose';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../errors/AppError.js';
import { ITEM_STATUS, Item } from '../models/Item.js';
import { USER_ACCOUNT_STATUS, User } from '../models/User.js';
import { Wishlist } from '../models/Wishlist.js';
import { toItemDisplayResponseDto } from '../utils/dtoMapper.js';

function assertValidObjectId(id, paramName = 'itemId') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BadRequestError(
      `The parameter '${paramName}' should be of type ObjectId`,
      'Invalid Parameter Type'
    );
  }
}

/**
 * Atomically toggles an item in the user's wishlist inside an ACID transaction
 * using global Item -> User -> Wishlist lock ordering:
 * 1. Lock Item via $inc: { wishlistVersion: 1 } to serialize against concurrent toggles & item deletion.
 * 2. Lock ACTIVE User via $inc: { rentalRequestVersion: 1 } to serialize against account deactivation.
 * 3. Atomically delete existing Wishlist entry (allowed even if item is now DELETED), or insert new
 *    entry only when item is non-DELETED and owner is not the caller.
 * Locking Item + User upfront ensures concurrent toggles serialize cleanly via WiredTiger WriteConflict
 * retries rather than failing unreliably on E11000.
 */
export async function toggleWishlistItem(userId, itemId, hooks = {}) {
  assertValidObjectId(itemId, 'itemId');

  const session = await mongoose.startSession();
  try {
    let wishlisted = false;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      // Phase 1: Lock Item FIRST (allows removing stale wishlist entry even if item is now DELETED)
      const lockedItem = await Item.findOneAndUpdate(
        { _id: itemId },
        { $inc: { wishlistVersion: 1 } },
        { session, new: true, runValidators: true }
      );

      if (!lockedItem) {
        throw new NotFoundError('Item not found');
      }

      if (lockedItem.owner.equals(userId)) {
        throw new ConflictError('You cannot add your own items to your wishlist.');
      }

      // Phase 2: Lock ACTIVE User SECOND
      const lockedUser = await User.findOneAndUpdate(
        { _id: userId, accountStatus: USER_ACCOUNT_STATUS.ACTIVE },
        { $inc: { rentalRequestVersion: 1 } },
        { session, new: true, runValidators: true }
      );
      if (!lockedUser) {
        throw new ForbiddenError('Account is deactivated');
      }

      if (hooks.beforeWishlistMutation) {
        await hooks.beforeWishlistMutation();
      }

      // Phase 3: Lock & toggle Wishlist LAST
      const removed = await Wishlist.findOneAndDelete(
        { user: userId, item: itemId },
        { session }
      );

      if (removed) {
        wishlisted = false;
        return;
      }

      if (
        lockedItem.status === ITEM_STATUS.DELETED ||
        lockedItem.ownerSnapshot?.accountStatus === USER_ACCOUNT_STATUS.DELETED
      ) {
        throw new ConflictError('Cannot add a deleted item to your wishlist.');
      }

      if (hooks.beforeWishlistInsert) {
        await hooks.beforeWishlistInsert();
      }

      await Wishlist.create([{ user: userId, item: itemId }], { session });
      wishlisted = true;
    });

    return { wishlisted };
  } catch (err) {
    if (err?.code === 11000 || err?.cause?.code === 11000) {
      throw new ConflictError('Item is already in your wishlist');
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

/**
 * Returns the authenticated user's saved wishlist items as ItemDisplayResponseDTO[],
 * excluding DELETED items and deactivated owners while masking owner phoneNumber.
 */
export async function getUserWishlist(userId) {
  const entries = await Wishlist.find({ user: userId })
    .sort({ createdAt: -1 })
    .populate({
      path: 'item',
      populate: [{ path: 'categorySet' }, { path: 'owner' }],
    });

  return entries
    .filter((entry) => {
      const item = entry.item;
      return (
        item &&
        item.status !== ITEM_STATUS.DELETED &&
        item.owner &&
        item.owner.accountStatus !== USER_ACCOUNT_STATUS.DELETED
      );
    })
    .map((entry) => toItemDisplayResponseDto(entry.item, { ownerPhoneNumber: null }));
}
