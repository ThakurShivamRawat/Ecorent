import mongoose from 'mongoose';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../errors/AppError.js';
import { ITEM_STATUS, Item, MAX_ITEM_QUANTITY } from '../models/Item.js';
import {
  CANCELLATION_REASON,
  MAX_TOTAL_COST_PAISE,
  PAYMENT_STATUS,
  RENTAL_STATUS,
  Transaction,
} from '../models/Transaction.js';
import { AADHAAR_STATUS, USER_ACCOUNT_STATUS, User } from '../models/User.js';
import { getNowLocalDateTime } from '../utils/dateTime.js';
import { toTransactionDto } from '../utils/dtoMapper.js';
import { calculateRentalCostPaise } from '../utils/money.js';

const IN_FLIGHT_RENTAL_STATUSES = [
  RENTAL_STATUS.PENDING_APPROVAL,
  RENTAL_STATUS.APPROVED,
  RENTAL_STATUS.ACTIVE,
  RENTAL_STATUS.RETURNED,
];

function assertValidObjectId(id, paramName = 'id') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BadRequestError(
      `The parameter '${paramName}' should be of type ObjectId`,
      'Invalid Parameter Type'
    );
  }
}

/**
 * Locks a unique set of User documents in ascending ObjectId order inside a transaction
 * to verify ACTIVE accountStatus and serialize against deactivateUserAccount.
 */
async function lockActiveUsersInOrder(userIds, session) {
  const uniqueSorted = [...new Set(userIds.map((id) => id.toString()))].sort((a, b) =>
    a.localeCompare(b)
  );
  const lockedMap = new Map();

  for (const uid of uniqueSorted) {
    const lockedUser = await User.findOneAndUpdate(
      { _id: uid, accountStatus: USER_ACCOUNT_STATUS.ACTIVE },
      { $inc: { rentalRequestVersion: 1 } },
      { session, new: true, runValidators: true }
    );
    lockedMap.set(uid, lockedUser);
  }

  return lockedMap;
}

/**
 * Initiates a PENDING_APPROVAL rental request inside an ACID transaction using global
 * Item -> User (sorted) -> Transaction lock order.
 * Does NOT deduct itemQuantity (deduction happens only upon owner approval).
 */
export async function initiateRental(
  borrowerId,
  validatedData,
  { appTimezone = 'Asia/Kolkata', nowMs = Date.now() } = {},
  hooks = {}
) {
  const { itemId, quantity, rentTime, rentTimeMs, returnTime, returnTimeMs } = validatedData;
  const session = await mongoose.startSession();

  try {
    let createdTx = null;
    let itemDoc = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      // Phase 1: Coordination lock on Item (never deducts itemQuantity on initiation)
      itemDoc = await Item.findOneAndUpdate(
        {
          _id: itemId,
          status: ITEM_STATUS.AVAILABLE,
          itemQuantity: { $gte: quantity },
        },
        { $inc: { bookingVersion: 1 } },
        { session, new: true, runValidators: true }
      );

      if (!itemDoc) {
        const existingItem = await Item.findById(itemId).session(session);
        if (!existingItem) {
          throw new NotFoundError('Item not found');
        }
        if (existingItem.status === ITEM_STATUS.DELETED) {
          throw new ConflictError('Cannot request rental: this item has been deleted.');
        }
        if (existingItem.status !== ITEM_STATUS.AVAILABLE) {
          throw new ConflictError('This item is currently unavailable for rent.');
        }
        throw new ConflictError(`Only ${existingItem.itemQuantity} units available.`);
      }

      if (itemDoc.owner.equals(borrowerId)) {
        throw new ConflictError('You cannot rent your own item.');
      }

      // Phase 2: Lock both Users (owner and borrower) in sorted ObjectId order
      const lockedUsers = await lockActiveUsersInOrder([itemDoc.owner, borrowerId], session);
      const lockedOwner = lockedUsers.get(itemDoc.owner.toString());
      const lockedBorrower = lockedUsers.get(borrowerId.toString());

      if (!lockedOwner) {
        throw new ConflictError('Owner account is deactivated and cannot accept rentals.');
      }
      if (!lockedBorrower) {
        throw new ForbiddenError('Account is deactivated');
      }
      if (lockedBorrower.verificationStatus !== AADHAAR_STATUS.VERIFIED) {
        throw new ConflictError(
          'Identity Verification Required: You must verify your Aadhaar before you can request a rental.'
        );
      }

      if (hooks.beforeTransactionWrite) {
        await hooks.beforeTransactionWrite();
      }

      // Phase 3: Enforce duplicate-request prevention + backend BigInt billing + insert Transaction
      const existingActive = await Transaction.findOne({
        borrower: borrowerId,
        item: itemId,
        rentalStatus: { $in: IN_FLIGHT_RENTAL_STATUSES },
      }).session(session);

      if (existingActive) {
        throw new ConflictError(
          'You already have an active or pending request for this item. Please wait for the owner to respond or complete your current rental.'
        );
      }

      const { totalCostPaise } = calculateRentalCostPaise({
        pricePerDayPaise: itemDoc.pricePerDayPaise,
        durationMs: returnTimeMs - rentTimeMs,
        quantity,
        maxTotalCostPaise: MAX_TOTAL_COST_PAISE,
      });

      const txNow = getNowLocalDateTime(appTimezone, nowMs);

      const [inserted] = await Transaction.create(
        [
          {
            paymentStatus: PAYMENT_STATUS.UNPAID,
            rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
            cancellationReason: CANCELLATION_REASON.NONE,
            item: itemDoc._id,
            borrower: lockedBorrower._id,
            owner: lockedOwner._id,
            rentTime,
            rentTimeMs,
            returnTime,
            returnTimeMs,
            transactionTime: txNow.str,
            transactionTimeMs: txNow.ms,
            totalCostPaise,
            securityDepositSnapshotPaise: itemDoc.securityDepositPaise ?? 0,
            quantity,
          },
        ],
        { session }
      );
      createdTx = inserted;
    });

    createdTx.item = itemDoc;
    return toTransactionDto(createdTx);
  } finally {
    await session.endSession();
  }
}

/**
 * Approves a PENDING_APPROVAL rental inside an ACID transaction using global
 * Item -> User -> Transaction lock order:
 * 1. Snapshot-read Transaction without write lock to discover item, quantity, and parties.
 * 2. Guarded atomic Item deduction (itemQuantity -= qty, outstandingQuantity += qty, NOTAVAILABLE if 0).
 * 3. Lock active owner & borrower in sorted ObjectId order.
 * 4. Guarded Transaction PENDING_APPROVAL -> APPROVED transition (aborts if guard fails).
 */
export async function approveRental(ownerId, transactionId, hooks = {}) {
  assertValidObjectId(transactionId, 'id');

  const session = await mongoose.startSession();
  try {
    let updatedTx = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      // Snapshot read only (no Transaction write lock acquired here)
      const txSnapshot = await Transaction.findById(transactionId).session(session);
      if (!txSnapshot) {
        throw new NotFoundError('Transaction not found');
      }
      if (!txSnapshot.owner.equals(ownerId)) {
        throw new ForbiddenError('Unauthorized: Only the item owner can approve this request.');
      }
      if (txSnapshot.rentalStatus !== RENTAL_STATUS.PENDING_APPROVAL) {
        throw new ConflictError('Only pending requests can be approved.');
      }

      // Phase 1: Guarded atomic inventory deduction on Item FIRST
      const updatedItem = await Item.findOneAndUpdate(
        {
          _id: txSnapshot.item,
          owner: ownerId,
          status: ITEM_STATUS.AVAILABLE,
          itemQuantity: { $gte: txSnapshot.quantity },
          $expr: {
            $lte: [{ $add: ['$itemQuantity', '$outstandingQuantity'] }, MAX_ITEM_QUANTITY],
          },
        },
        {
          $inc: {
            itemQuantity: -txSnapshot.quantity,
            outstandingQuantity: txSnapshot.quantity,
            bookingVersion: 1,
          },
        },
        { session, new: true, runValidators: true }
      );

      if (!updatedItem) {
        const existingItem = await Item.findById(txSnapshot.item).session(session);
        if (!existingItem || existingItem.status === ITEM_STATUS.DELETED) {
          throw new ConflictError('Cannot approve rental: item has been deleted.');
        }
        if (existingItem.itemQuantity < txSnapshot.quantity || existingItem.status !== ITEM_STATUS.AVAILABLE) {
          throw new ConflictError('Not enough inventory remaining to approve this request.');
        }
        throw new ConflictError('Inventory state prevents approving this request.');
      }

      if (updatedItem.itemQuantity === 0) {
        await Item.updateOne(
          { _id: updatedItem._id },
          { $set: { status: ITEM_STATUS.NOTAVAILABLE } },
          { session }
        );
      }

      // Phase 2: Lock active Users (owner and borrower) in sorted ObjectId order
      const lockedUsers = await lockActiveUsersInOrder([ownerId, txSnapshot.borrower], session);
      if (!lockedUsers.get(ownerId.toString())) {
        throw new ForbiddenError('Account is deactivated');
      }
      if (!lockedUsers.get(txSnapshot.borrower.toString())) {
        throw new ConflictError('Cannot approve rental: borrower account has been deactivated.');
      }

      if (hooks.beforeTransactionWrite) {
        await hooks.beforeTransactionWrite();
      }

      // Phase 3: Guarded Transaction transition PENDING_APPROVAL -> APPROVED
      updatedTx = await Transaction.findOneAndUpdate(
        {
          _id: transactionId,
          owner: ownerId,
          rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
        },
        { $set: { rentalStatus: RENTAL_STATUS.APPROVED } },
        { session, new: true, runValidators: true }
      ).populate('item');

      if (!updatedTx) {
        throw new ConflictError('Only pending requests can be approved.');
      }
    });

    return toTransactionDto(updatedTx);
  } finally {
    await session.endSession();
  }
}

export async function getHistory(borrowerId) {
  const txs = await Transaction.find({ borrower: borrowerId })
    .populate('item')
    .sort({ transactionTimeMs: -1, createdAt: -1 });
  return txs.map(toTransactionDto);
}

export async function getOwnerRequests(ownerId) {
  const txs = await Transaction.find({ owner: ownerId })
    .populate('item')
    .sort({ transactionTimeMs: -1, createdAt: -1 });
  return txs.map(toTransactionDto);
}

/**
 * Rejects a PENDING_APPROVAL rental request (single-document Transaction update).
 */
export async function rejectRental(ownerId, transactionId) {
  assertValidObjectId(transactionId, 'id');

  const updated = await Transaction.findOneAndUpdate(
    {
      _id: transactionId,
      owner: ownerId,
      rentalStatus: RENTAL_STATUS.PENDING_APPROVAL,
    },
    {
      $set: {
        rentalStatus: RENTAL_STATUS.REJECTED,
        cancellationReason: CANCELLATION_REASON.OWNER_REJECTED,
      },
    },
    { new: true, runValidators: true }
  ).populate('item');

  if (!updated) {
    const existing = await Transaction.findById(transactionId);
    if (!existing) {
      throw new NotFoundError('Transaction not found');
    }
    if (!existing.owner.equals(ownerId)) {
      throw new ForbiddenError('Unauthorized: Only the item owner can reject this request.');
    }
    throw new ConflictError('Only pending requests can be rejected.');
  }

  return toTransactionDto(updated);
}

/**
 * Simulated payment confirmation by the borrower (APPROVED + UNPAID -> APPROVED + PAID).
 * No external payment gateway is invoked.
 */
export async function confirmPayment(borrowerId, transactionId, hooks = {}) {
  assertValidObjectId(transactionId, 'id');

  const session = await mongoose.startSession();
  try {
    let updated = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      updated = await Transaction.findOneAndUpdate(
        {
          _id: transactionId,
          borrower: borrowerId,
          rentalStatus: RENTAL_STATUS.APPROVED,
          paymentStatus: PAYMENT_STATUS.UNPAID,
        },
        { $set: { paymentStatus: PAYMENT_STATUS.PAID } },
        { session, new: true, runValidators: true }
      ).populate('item');

      if (!updated) {
        const existing = await Transaction.findById(transactionId).session(session);
        if (!existing) {
          throw new NotFoundError('Transaction not found');
        }
        if (!existing.borrower.equals(borrowerId)) {
          throw new ForbiddenError('Unauthorized: Only the renter can perform this action.');
        }
        if (existing.rentalStatus !== RENTAL_STATUS.APPROVED) {
          throw new ConflictError('Request must be approved by the owner before payment.');
        }
        if (existing.paymentStatus === PAYMENT_STATUS.PAID) {
          throw new ConflictError('This transaction has already been paid for.');
        }
        throw new ConflictError('Cannot confirm payment for this transaction.');
      }
    });

    return toTransactionDto(updated);
  } finally {
    await session.endSession();
  }
}

/**
 * Activates a PAID APPROVED rental (APPROVED + PAID -> ACTIVE).
 */
export async function activateRental(borrowerId, transactionId) {
  assertValidObjectId(transactionId, 'id');

  const updated = await Transaction.findOneAndUpdate(
    {
      _id: transactionId,
      borrower: borrowerId,
      rentalStatus: RENTAL_STATUS.APPROVED,
      paymentStatus: PAYMENT_STATUS.PAID,
    },
    { $set: { rentalStatus: RENTAL_STATUS.ACTIVE } },
    { new: true, runValidators: true }
  ).populate('item');

  if (!updated) {
    const existing = await Transaction.findById(transactionId);
    if (!existing) {
      throw new NotFoundError('Transaction not found');
    }
    if (!existing.borrower.equals(borrowerId)) {
      throw new ForbiddenError('Unauthorized: Only the renter can perform this action.');
    }
    if (existing.paymentStatus === PAYMENT_STATUS.UNPAID) {
      throw new ConflictError('Payment must be completed before starting rental.');
    }
    throw new ConflictError('Only approved requests can be activated.');
  }

  return toTransactionDto(updated);
}

/**
 * Owner cancels an APPROVED + UNPAID rental -> REJECTED and restores inventory
 * inside an ACID transaction using global Item -> Transaction lock ordering.
 */
export async function cancelUnpaidRental(ownerId, transactionId, hooks = {}) {
  assertValidObjectId(transactionId, 'id');

  const session = await mongoose.startSession();
  try {
    let updatedTx = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      const txSnapshot = await Transaction.findById(transactionId).session(session);
      if (!txSnapshot) {
        throw new NotFoundError('Transaction not found');
      }
      if (!txSnapshot.owner.equals(ownerId)) {
        throw new ForbiddenError('Unauthorized: Only the item owner can cancel this.');
      }
      if (
        txSnapshot.rentalStatus !== RENTAL_STATUS.APPROVED ||
        txSnapshot.paymentStatus === PAYMENT_STATUS.PAID
      ) {
        throw new ConflictError('You can only cancel approved, unpaid requests.');
      }

      // Phase 1: Lock & restore Item FIRST
      const updatedItem = await Item.findOneAndUpdate(
        {
          _id: txSnapshot.item,
          owner: ownerId,
          status: { $ne: ITEM_STATUS.DELETED },
          outstandingQuantity: { $gte: txSnapshot.quantity },
          $expr: {
            $lte: [{ $add: ['$itemQuantity', '$outstandingQuantity'] }, MAX_ITEM_QUANTITY],
          },
        },
        {
          $inc: {
            itemQuantity: txSnapshot.quantity,
            outstandingQuantity: -txSnapshot.quantity,
            bookingVersion: 1,
          },
        },
        { session, new: true, runValidators: true }
      );

      if (!updatedItem) {
        throw new ConflictError('Cannot restock item: item is missing, deleted, or inconsistent.');
      }

      if (updatedItem.status === ITEM_STATUS.NOTAVAILABLE && updatedItem.itemQuantity > 0) {
        await Item.updateOne(
          { _id: updatedItem._id },
          { $set: { status: ITEM_STATUS.AVAILABLE } },
          { session }
        );
      }

      if (hooks.beforeTransactionWrite) {
        await hooks.beforeTransactionWrite();
      }

      // Phase 2: Guarded Transaction transition APPROVED + UNPAID -> REJECTED
      updatedTx = await Transaction.findOneAndUpdate(
        {
          _id: transactionId,
          owner: ownerId,
          rentalStatus: RENTAL_STATUS.APPROVED,
          paymentStatus: PAYMENT_STATUS.UNPAID,
        },
        {
          $set: {
            rentalStatus: RENTAL_STATUS.REJECTED,
            cancellationReason: CANCELLATION_REASON.OWNER_CANCELLED_UNPAID,
          },
        },
        { session, new: true, runValidators: true }
      ).populate('item');

      if (!updatedTx) {
        throw new ConflictError('You can only cancel approved, unpaid requests.');
      }
    });

    return toTransactionDto(updatedTx);
  } finally {
    await session.endSession();
  }
}

/**
 * Borrower cancels their own UNPAID request:
 * - PENDING_APPROVAL -> CLOSED (no inventory change)
 * - APPROVED + UNPAID -> CLOSED (restores inventory first via Item -> Transaction lock order)
 */
export async function cancelMyRequest(borrowerId, transactionId, hooks = {}) {
  assertValidObjectId(transactionId, 'id');

  const session = await mongoose.startSession();
  try {
    let updatedTx = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      const txSnapshot = await Transaction.findById(transactionId).session(session);
      if (!txSnapshot) {
        throw new NotFoundError('Transaction not found');
      }
      if (!txSnapshot.borrower.equals(borrowerId)) {
        throw new ForbiddenError('Unauthorized: Only the borrower can cancel their own request.');
      }
      if (txSnapshot.paymentStatus === PAYMENT_STATUS.PAID) {
        throw new ConflictError(
          'You cannot cancel a request after payment has been made. Please contact the owner.'
        );
      }
      if (
        txSnapshot.rentalStatus !== RENTAL_STATUS.PENDING_APPROVAL &&
        txSnapshot.rentalStatus !== RENTAL_STATUS.APPROVED
      ) {
        throw new ConflictError('This request can no longer be cancelled.');
      }

      if (txSnapshot.rentalStatus === RENTAL_STATUS.APPROVED) {
        const updatedItem = await Item.findOneAndUpdate(
          {
            _id: txSnapshot.item,
            status: { $ne: ITEM_STATUS.DELETED },
            outstandingQuantity: { $gte: txSnapshot.quantity },
            $expr: {
              $lte: [{ $add: ['$itemQuantity', '$outstandingQuantity'] }, MAX_ITEM_QUANTITY],
            },
          },
          {
            $inc: {
              itemQuantity: txSnapshot.quantity,
              outstandingQuantity: -txSnapshot.quantity,
              bookingVersion: 1,
            },
          },
          { session, new: true, runValidators: true }
        );

        if (!updatedItem) {
          throw new ConflictError('Cannot restock item: item is missing, deleted, or inconsistent.');
        }

        if (updatedItem.status === ITEM_STATUS.NOTAVAILABLE && updatedItem.itemQuantity > 0) {
          await Item.updateOne(
            { _id: updatedItem._id },
            { $set: { status: ITEM_STATUS.AVAILABLE } },
            { session }
          );
        }
      }

      if (hooks.beforeTransactionWrite) {
        await hooks.beforeTransactionWrite();
      }

      // Match exact observed rentalStatus so PENDING_APPROVAL cannot skip restock on concurrent approve.
      updatedTx = await Transaction.findOneAndUpdate(
        {
          _id: transactionId,
          borrower: borrowerId,
          rentalStatus: txSnapshot.rentalStatus,
          paymentStatus: PAYMENT_STATUS.UNPAID,
        },
        {
          $set: {
            rentalStatus: RENTAL_STATUS.CLOSED,
            cancellationReason: CANCELLATION_REASON.BORROWER_CANCELLED,
          },
        },
        { session, new: true, runValidators: true }
      ).populate('item');

      if (!updatedTx) {
        throw new ConflictError('This request can no longer be cancelled.');
      }
    });

    return toTransactionDto(updatedTx);
  } finally {
    await session.endSession();
  }
}

/**
 * Owner marks an ACTIVE rental as physically RETURNED (single-document Transaction transition).
 */
export async function returnRental(ownerId, transactionId, hooks = {}) {
  assertValidObjectId(transactionId, 'id');

  const session = await mongoose.startSession();
  try {
    let updated = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      updated = await Transaction.findOneAndUpdate(
        {
          _id: transactionId,
          owner: ownerId,
          rentalStatus: RENTAL_STATUS.ACTIVE,
        },
        { $set: { rentalStatus: RENTAL_STATUS.RETURNED } },
        { session, new: true, runValidators: true }
      ).populate('item');

      if (!updated) {
        const existing = await Transaction.findById(transactionId).session(session);
        if (!existing) {
          throw new NotFoundError('Transaction not found');
        }
        if (!existing.owner.equals(ownerId)) {
          throw new ForbiddenError('Unauthorized: Only the owner can perform this action.');
        }
        throw new ConflictError('Only currently active rentals can be returned.');
      }
    });

    return toTransactionDto(updated);
  } finally {
    await session.endSession();
  }
}

/**
 * Owner finalizes a RETURNED rental inside an ACID transaction (Item -> Transaction lock order):
 * - isDamaged=false: restocks itemQuantity, decreases outstandingQuantity, restores AVAILABLE if > 0.
 * - isDamaged=true: decreases outstandingQuantity without adding damaged units back to itemQuantity,
 *   and records isDamaged=true + damagedQuantity.
 */
export async function finalizeReturn(ownerId, transactionId, isDamaged = false, hooks = {}) {
  assertValidObjectId(transactionId, 'id');

  const session = await mongoose.startSession();
  try {
    let updatedTx = null;

    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      const txSnapshot = await Transaction.findById(transactionId).session(session);
      if (!txSnapshot) {
        throw new NotFoundError('Transaction not found');
      }
      if (!txSnapshot.owner.equals(ownerId)) {
        throw new ForbiddenError('Unauthorized: Only the owner can finalize this transaction.');
      }
      if (txSnapshot.rentalStatus !== RENTAL_STATUS.RETURNED) {
        throw new ConflictError(
          "You can only finalize a return after the item has been physically marked as 'Returned'."
        );
      }

      // Phase 1: Guarded atomic Item update FIRST
      const incFields = isDamaged
        ? {
            outstandingQuantity: -txSnapshot.quantity,
            bookingVersion: 1,
          }
        : {
            itemQuantity: txSnapshot.quantity,
            outstandingQuantity: -txSnapshot.quantity,
            bookingVersion: 1,
          };

      const updatedItem = await Item.findOneAndUpdate(
        {
          _id: txSnapshot.item,
          owner: ownerId,
          status: { $ne: ITEM_STATUS.DELETED },
          outstandingQuantity: { $gte: txSnapshot.quantity },
          $expr: {
            $lte: [{ $add: ['$itemQuantity', '$outstandingQuantity'] }, MAX_ITEM_QUANTITY],
          },
        },
        { $inc: incFields },
        { session, new: true, runValidators: true }
      );

      if (!updatedItem) {
        const existingItem = await Item.findById(txSnapshot.item).session(session);
        if (!existingItem || existingItem.status === ITEM_STATUS.DELETED) {
          throw new ConflictError('Cannot finalize return: item is missing or has been deleted.');
        }
        throw new ConflictError('Inventory state inconsistency prevents finalizing this return.');
      }

      if (!isDamaged && updatedItem.status === ITEM_STATUS.NOTAVAILABLE && updatedItem.itemQuantity > 0) {
        await Item.updateOne(
          { _id: updatedItem._id },
          { $set: { status: ITEM_STATUS.AVAILABLE } },
          { session }
        );
      }

      if (hooks.beforeTransactionWrite) {
        await hooks.beforeTransactionWrite();
      }

      // Phase 2: Guarded Transaction transition RETURNED -> CLOSED
      updatedTx = await Transaction.findOneAndUpdate(
        {
          _id: transactionId,
          owner: ownerId,
          rentalStatus: RENTAL_STATUS.RETURNED,
        },
        {
          $set: {
            rentalStatus: RENTAL_STATUS.CLOSED,
            cancellationReason: CANCELLATION_REASON.COMPLETED,
            isDamaged: Boolean(isDamaged),
            damagedQuantity: isDamaged ? txSnapshot.quantity : 0,
          },
        },
        { session, new: true, runValidators: true }
      ).populate('item');

      if (!updatedTx) {
        throw new ConflictError(
          "You can only finalize a return after the item has been physically marked as 'Returned'."
        );
      }
    });

    return toTransactionDto(updatedTx);
  } finally {
    await session.endSession();
  }
}
