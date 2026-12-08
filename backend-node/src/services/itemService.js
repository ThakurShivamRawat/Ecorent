import mongoose from 'mongoose';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../errors/AppError.js';
import { Category } from '../models/Category.js';
import { ITEM_STATUS, Item, MAX_ITEM_QUANTITY } from '../models/Item.js';
import { CANCELLATION_REASON, RENTAL_STATUS, Transaction } from '../models/Transaction.js';
import { AADHAAR_STATUS, USER_ACCOUNT_STATUS, User } from '../models/User.js';
import {
  toItemAddUpdateResponseDto,
  toItemDisplayResponseDto,
  toSearchResultDto,
} from '../utils/dtoMapper.js';

function assertValidObjectId(id, paramName = 'itemId') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BadRequestError(
      `The parameter '${paramName}' should be of type ObjectId`,
      'Invalid Parameter Type'
    );
  }
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function lockAndVerifyCategories(categoryIds, session) {
  const sorted = [...new Set(categoryIds)].sort((a, b) => a.localeCompare(b));
  const lockedCategories = [];

  for (const catId of sorted) {
    const cat = await Category.findOneAndUpdate(
      { _id: catId },
      { $inc: { categoryVersion: 1 } },
      { session, new: true, runValidators: true }
    );
    if (!cat) {
      throw new NotFoundError(`Category not found with ID: ${catId}`);
    }
    lockedCategories.push(cat);
  }

  return lockedCategories;
}

/**
 * Explicit exception to existing-document lock order:
 * Locks existing Categories (sorted) -> active verified User -> inserts new Item.
 */
export async function addItem(userId, validatedData, hooks = {}) {
  const session = await mongoose.startSession();
  try {
    let createdItem = null;
    let lockedCategories = [];

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      lockedCategories = await lockAndVerifyCategories(validatedData.categorySet, session);

      const lockedOwner = await User.findOneAndUpdate(
        { _id: userId, accountStatus: USER_ACCOUNT_STATUS.ACTIVE },
        { $inc: { rentalRequestVersion: 1 } },
        { session, new: true, runValidators: true }
      );

      if (!lockedOwner) {
        throw new ForbiddenError('Account is deactivated');
      }

      if (lockedOwner.verificationStatus !== AADHAAR_STATUS.VERIFIED) {
        throw new ConflictError(
          'Identity Verification Required: Please verify your Aadhaar in your profile settings before listing items.'
        );
      }

      if (hooks.beforeItemInsert) {
        await hooks.beforeItemInsert();
      }

      const [inserted] = await Item.create(
        [
          {
            itemName: validatedData.itemName,
            itemDescription: validatedData.itemDescription,
            imageURl: validatedData.imageURl,
            owner: lockedOwner._id,
            ownerSnapshot: {
              ownerName: lockedOwner.userFullName,
              userCity: lockedOwner.userCity,
              userState: lockedOwner.userState,
              userPincode: lockedOwner.userPincode,
              accountStatus: lockedOwner.accountStatus,
            },
            status: ITEM_STATUS.AVAILABLE,
            categorySet: lockedCategories.map((c) => c._id),
            itemQuantity: validatedData.itemQuantity,
            outstandingQuantity: 0,
            pricePerDayPaise: validatedData.pricePerDayPaise,
            securityDepositPaise: validatedData.securityDepositPaise,
          },
        ],
        { session }
      );
      createdItem = inserted;
    });

    createdItem.categorySet = lockedCategories;
    return toItemAddUpdateResponseDto(createdItem);
  } finally {
    await session.endSession();
  }
}

/**
 * Updates an owned non-DELETED item using global Category -> Item lock order.
 * Enforces itemQuantity + outstandingQuantity <= 10,000 and never reactivates DELETED items.
 */
export async function updateItem(userId, itemId, validatedData, hooks = {}) {
  assertValidObjectId(itemId, 'itemId');

  const session = await mongoose.startSession();
  try {
    let updatedItem = null;
    let lockedCategories = [];

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      // Phase 1: Lock and verify referenced Categories FIRST (sorted ObjectId order)
      lockedCategories = await lockAndVerifyCategories(validatedData.categorySet, session);

      // Phase 2: Lock and update owned non-DELETED Item SECOND
      const nextStatus =
        validatedData.itemQuantity === 0 ? ITEM_STATUS.NOTAVAILABLE : ITEM_STATUS.AVAILABLE;

      updatedItem = await Item.findOneAndUpdate(
        {
          _id: itemId,
          owner: userId,
          status: { $ne: ITEM_STATUS.DELETED },
          $expr: {
            $lte: [{ $add: ['$outstandingQuantity', validatedData.itemQuantity] }, MAX_ITEM_QUANTITY],
          },
        },
        {
          $set: {
            itemName: validatedData.itemName,
            itemDescription: validatedData.itemDescription,
            imageURl: validatedData.imageURl,
            categorySet: validatedData.categorySet,
            itemQuantity: validatedData.itemQuantity,
            status: nextStatus,
            pricePerDayPaise: validatedData.pricePerDayPaise,
            securityDepositPaise: validatedData.securityDepositPaise,
          },
          $inc: { bookingVersion: 1 },
        },
        { session, new: true, runValidators: true }
      );

      if (!updatedItem) {
        const existing = await Item.findById(itemId).session(session);
        if (!existing) {
          throw new NotFoundError('Item not found');
        }
        if (existing.status === ITEM_STATUS.DELETED) {
          throw new ConflictError('Cannot update an item that has been deleted.');
        }
        if (!existing.owner.equals(userId)) {
          throw new ForbiddenError('Unauthorized: You cannot update someone else\'s item.');
        }
        throw new ConflictError(
          `Cannot set available quantity to ${validatedData.itemQuantity}: ${existing.outstandingQuantity} unit(s) are currently rented out, which would exceed the maximum total inventory of ${MAX_ITEM_QUANTITY}.`
        );
      }

      if (hooks.beforeCommit) {
        await hooks.beforeCommit();
      }
    });

    updatedItem.categorySet = lockedCategories;
    return toItemAddUpdateResponseDto(updatedItem);
  } finally {
    await session.endSession();
  }
}

/**
 * Soft-deletes an owned item inside a transaction using Item -> Transaction lock order.
 * Blocks if APPROVED/ACTIVE/RETURNED rentals exist or outstandingQuantity > 0,
 * and rejects any PENDING_APPROVAL requests on the item.
 */
export async function deleteItem(userId, itemId, hooks = {}) {
  assertValidObjectId(itemId, 'itemId');

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      const lockedItem = await Item.findOneAndUpdate(
        {
          _id: itemId,
          owner: userId,
          status: { $ne: ITEM_STATUS.DELETED },
        },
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
        if (!existing.owner.equals(userId)) {
          throw new ForbiddenError('Unauthorized: You cannot delete someone else\'s item.');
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
        throw new ConflictError(
          'Cannot delete item: It is currently rented out or approved for pickup.'
        );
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

export async function displayMyItems(userId) {
  const items = await Item.find({
    owner: userId,
    status: { $ne: ITEM_STATUS.DELETED },
  })
    .populate('categorySet')
    .populate('owner')
    .sort({ createdAt: -1 });

  return items.map((item) =>
    toItemDisplayResponseDto(item, { ownerPhoneNumber: item.owner?.phoneNumber ?? null })
  );
}

export async function displayItem(itemId, currentUser) {
  assertValidObjectId(itemId, 'itemId');

  const item = await Item.findById(itemId).populate('categorySet').populate('owner');
  if (
    !item ||
    item.status === ITEM_STATUS.DELETED ||
    !item.owner ||
    item.owner.accountStatus === USER_ACCOUNT_STATUS.DELETED
  ) {
    throw new NotFoundError('Item not found or has been removed.');
  }

  const currentUserId = currentUser?._id;
  const isOwner = Boolean(currentUserId && item.owner._id.equals(currentUserId));

  if (item.status === ITEM_STATUS.NOTAVAILABLE && !isOwner) {
    if (!currentUserId) {
      throw new ConflictError('This item is currently unavailable.');
    }
    const borrowerTx = await Transaction.findOne({
      item: itemId,
      borrower: currentUserId,
      rentalStatus: {
        $in: [
          RENTAL_STATUS.PENDING_APPROVAL,
          RENTAL_STATUS.APPROVED,
          RENTAL_STATUS.ACTIVE,
          RENTAL_STATUS.RETURNED,
        ],
      },
    });
    if (!borrowerTx) {
      throw new ConflictError('This item is currently unavailable.');
    }
  }

  let ownerPhoneNumber = null;
  if (currentUserId) {
    if (isOwner) {
      ownerPhoneNumber = item.owner.phoneNumber;
    } else {
      const authorizedTx = await Transaction.findOne({
        item: itemId,
        borrower: currentUserId,
        rentalStatus: {
          $in: [RENTAL_STATUS.APPROVED, RENTAL_STATUS.ACTIVE, RENTAL_STATUS.RETURNED],
        },
      });
      if (authorizedTx) {
        ownerPhoneNumber = item.owner.phoneNumber;
      }
    }
  }

  return toItemDisplayResponseDto(item, { ownerPhoneNumber });
}

export async function searchItems({ query, categoryId, pincode }) {
  const filter = {
    status: ITEM_STATUS.AVAILABLE,
    itemQuantity: { $gt: 0 },
    'ownerSnapshot.accountStatus': USER_ACCOUNT_STATUS.ACTIVE,
  };

  if (categoryId !== undefined && categoryId !== null && String(categoryId).trim() !== '') {
    const cleanCatId = String(categoryId).trim();
    assertValidObjectId(cleanCatId, 'categoryId');
    filter.categorySet = new mongoose.Types.ObjectId(cleanCatId);
  }

  if (typeof pincode === 'string' && pincode.trim().length > 0) {
    filter['ownerSnapshot.userPincode'] = pincode.trim();
  }

  if (typeof query === 'string' && query.trim().length > 0) {
    const keywords = query.trim().split(/\s+/);
    filter.$and = keywords.map((word) => ({
      itemName: { $regex: escapeRegex(word), $options: 'i' },
    }));
  }

  const items = await Item.find(filter).populate('owner').sort({ createdAt: -1 });
  return items.map(toSearchResultDto);
}
