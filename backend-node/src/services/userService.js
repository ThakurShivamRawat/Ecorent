import mongoose from 'mongoose';
import { ConflictError, NotFoundError } from '../errors/AppError.js';
import { ITEM_STATUS, Item } from '../models/Item.js';
import { CANCELLATION_REASON, RENTAL_STATUS, Transaction } from '../models/Transaction.js';
import { AADHAAR_STATUS, USER_ACCOUNT_STATUS, USER_ROLES, User } from '../models/User.js';
import { toProfileInfoDto } from '../utils/dtoMapper.js';

export async function getUserProfile(userId) {
  const user = await User.findById(userId).select('+userAadhaar');
  if (!user) {
    throw new NotFoundError('User not found');
  }
  return toProfileInfoDto(user);
}

/**
 * Updates allowed personal profile fields only (ignoring role, password, phoneNumber,
 * accountStatus, and Aadhaar) and syncs ownerSnapshot on owned Items inside a transaction
 * using global Item -> User lock order.
 */
export async function updateUserProfile(userId, validatedData, hooks = {}) {
  const session = await mongoose.startSession();
  try {
    let updatedUser = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      // Phase 1: Lock owned Items in ascending ObjectId order and sync ownerSnapshot
      const ownedItems = await Item.find({ owner: userId }).select('_id').session(session);
      const sortedItemIds = ownedItems
        .map((doc) => doc._id)
        .sort((a, b) => a.toString().localeCompare(b.toString()));

      for (const itemId of sortedItemIds) {
        await Item.findOneAndUpdate(
          { _id: itemId },
          {
            $set: {
              'ownerSnapshot.ownerName': validatedData.userFullName,
              'ownerSnapshot.userCity': validatedData.userCity,
              'ownerSnapshot.userState': validatedData.userState,
              'ownerSnapshot.userPincode': validatedData.userPincode,
            },
          },
          { session, runValidators: true }
        );
      }

      // Phase 2: Lock and update User (whitelisted fields only)
      updatedUser = await User.findOneAndUpdate(
        { _id: userId, accountStatus: USER_ACCOUNT_STATUS.ACTIVE },
        {
          $set: {
            userFullName: validatedData.userFullName,
            userCity: validatedData.userCity,
            userState: validatedData.userState,
            userPincode: validatedData.userPincode,
            userDob: validatedData.userDob,
          },
        },
        { session, new: true, runValidators: true }
      ).select('+userAadhaar');

      if (!updatedUser) {
        throw new NotFoundError('User not found');
      }
    });

    return toProfileInfoDto(updatedUser);
  } finally {
    await session.endSession();
  }
}

/**
 * Manual / self-attested Aadhaar entry (12-digit format + uniqueness check only).
 * NOTE: This does NOT perform UIDAI OTP or external government eKYC verification,
 * and stores userAadhaar without field-level encryption at rest in MongoDB.
 * Raw Aadhaar is never returned or logged.
 */
export async function verifyAadhaarManual(userId, { userAadhaar }) {
  const existing = await User.findById(userId);
  if (!existing) {
    throw new NotFoundError('User not found');
  }
  if (existing.verificationStatus === AADHAAR_STATUS.VERIFIED) {
    throw new ConflictError('Aadhaar is already verified for this account.');
  }

  const updated = await User.findOneAndUpdate(
    {
      _id: userId,
      accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
      verificationStatus: AADHAAR_STATUS.NOT_VERIFIED,
    },
    {
      $set: {
        userAadhaar,
        verificationStatus: AADHAAR_STATUS.VERIFIED,
      },
    },
    { new: true, runValidators: true }
  ).select('+userAadhaar');

  if (!updated) {
    throw new ConflictError('Unable to verify Aadhaar for this account.');
  }

  return toProfileInfoDto(updated);
}

/**
 * Deactivates the authenticated user's account atomically using global Item -> User -> Transaction
 * lock ordering:
 * 1. Fetch owned Item IDs INSIDE the retryable callback, sort ascending, lock & mark DELETED.
 * 2. Lock & mark target User DELETED.
 * 3. Block if APPROVED/ACTIVE/RETURNED rentals exist (as owner or borrower) or if any owned item
 *    has non-zero outstandingQuantity; otherwise reject all PENDING_APPROVAL requests (owner or borrower).
 */
export async function deactivateUserAccount(
  userId,
  hooks = {},
  { disallowAdminRole = false } = {}
) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      // Phase 1: Fresh query of owned Item IDs inside retry callback, sorted by ObjectId
      const ownedItems = await Item.find({ owner: userId }).select('_id').session(session);
      const sortedItemIds = ownedItems
        .map((doc) => doc._id)
        .sort((a, b) => a.toString().localeCompare(b.toString()));

      const lockedItems = [];
      for (const itemId of sortedItemIds) {
        const lockedItem = await Item.findOneAndUpdate(
          { _id: itemId },
          {
            $set: {
              status: ITEM_STATUS.DELETED,
              'ownerSnapshot.accountStatus': USER_ACCOUNT_STATUS.DELETED,
            },
            $inc: { bookingVersion: 1, wishlistVersion: 1 },
          },
          { session, new: true, runValidators: true }
        );
        if (lockedItem) {
          lockedItems.push(lockedItem);
        }
      }

      // Phase 2: Lock and deactivate User
      const userFilter = { _id: userId, accountStatus: USER_ACCOUNT_STATUS.ACTIVE };
      if (disallowAdminRole) {
        userFilter.role = { $ne: USER_ROLES.ADMIN };
      }

      const deactivatedUser = await User.findOneAndUpdate(
        userFilter,
        {
          $set: { accountStatus: USER_ACCOUNT_STATUS.DELETED },
          $inc: { rentalRequestVersion: 1 },
        },
        { session, new: true, runValidators: true }
      );

      if (!deactivatedUser) {
        const exists = await User.findById(userId).session(session);
        if (!exists) {
          throw new NotFoundError('User not found');
        }
        if (disallowAdminRole && exists.role === USER_ROLES.ADMIN) {
          throw new ConflictError('Cannot deactivate an administrator account.');
        }
        throw new ConflictError('Account is already deactivated.');
      }

      // Phase 3: Check blocking rentals & inventory consistency, then reject pending requests
      const blockingTx = await Transaction.findOne({
        $or: [{ borrower: userId }, { owner: userId }],
        rentalStatus: {
          $in: [RENTAL_STATUS.APPROVED, RENTAL_STATUS.ACTIVE, RENTAL_STATUS.RETURNED],
        },
      }).session(session);

      if (blockingTx) {
        throw new ConflictError('You cannot deactivate your account with active rentals in progress.');
      }

      const inconsistentItem = lockedItems.find((item) => item.outstandingQuantity > 0);
      if (inconsistentItem) {
        throw new ConflictError(
          'Inventory state inconsistency detected: item has non-zero outstandingQuantity without active rental records.'
        );
      }

      await Transaction.updateMany(
        {
          $or: [{ owner: userId }, { borrower: userId }],
          rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
        },
        {
          $set: {
            rentalStatus: RENTAL_STATUS.REJECTED,
            cancellationReason: CANCELLATION_REASON.ACCOUNT_DEACTIVATED,
          },
        },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
}
