import mongoose from 'mongoose';
import { MAX_ITEM_QUANTITY, MAX_SECURITY_DEPOSIT_PAISE } from './Item.js';

export const PAYMENT_STATUS = Object.freeze({
  PAID: 'PAID',
  UNPAID: 'UNPAID',
});

export const RENTAL_STATUS = Object.freeze({
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  ACTIVE: 'ACTIVE',
  RETURNED: 'RETURNED',
  CLOSED: 'CLOSED',
});

export const CANCELLATION_REASON = Object.freeze({
  NONE: 'NONE',
  BORROWER_CANCELLED: 'BORROWER_CANCELLED',
  OWNER_CANCELLED_UNPAID: 'OWNER_CANCELLED_UNPAID',
  OWNER_REJECTED: 'OWNER_REJECTED',
  ACCOUNT_DEACTIVATED: 'ACCOUNT_DEACTIVATED',
  COMPLETED: 'COMPLETED',
});

export const MAX_TOTAL_COST_PAISE = 1_000_000_000_000; // ₹10,00,00,00,000 (< MAX_SAFE_INTEGER)
const LOCAL_DATE_TIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

const transactionSchema = new mongoose.Schema(
  {
    paymentStatus: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.UNPAID,
      required: true,
    },
    rentalStatus: {
      type: String,
      enum: Object.values(RENTAL_STATUS),
      default: RENTAL_STATUS.PENDING_APPROVAL,
      required: true,
    },
    cancellationReason: {
      type: String,
      enum: Object.values(CANCELLATION_REASON),
      default: CANCELLATION_REASON.NONE,
      required: true,
    },
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
    borrower: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // Timezone-free LocalDateTime strings (YYYY-MM-DDTHH:mm:ss) preserving Spring semantics.
    rentTime: {
      type: String,
      required: true,
      match: LOCAL_DATE_TIME_REGEX,
    },
    rentTimeMs: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'rentTimeMs must be a safe integer',
      },
    },
    returnTime: {
      type: String,
      required: true,
      match: LOCAL_DATE_TIME_REGEX,
    },
    returnTimeMs: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'returnTimeMs must be a safe integer',
      },
    },
    transactionTime: {
      type: String,
      required: true,
      match: LOCAL_DATE_TIME_REGEX,
    },
    transactionTimeMs: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'transactionTimeMs must be a safe integer',
      },
    },
    totalCostPaise: {
      type: Number,
      required: true,
      min: 0,
      max: MAX_TOTAL_COST_PAISE,
      validate: {
        validator: Number.isSafeInteger,
        message: 'totalCostPaise must be a safe integer',
      },
    },
    securityDepositSnapshotPaise: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      max: MAX_SECURITY_DEPOSIT_PAISE,
      validate: {
        validator: Number.isSafeInteger,
        message: 'securityDepositSnapshotPaise must be a safe integer',
      },
    },
    isDamaged: {
      type: Boolean,
      default: false,
      required: true,
    },
    damagedQuantity: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      max: MAX_ITEM_QUANTITY,
      validate: {
        validator: Number.isSafeInteger,
        message: 'damagedQuantity must be a safe integer',
      },
    },
    quantity: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
      max: MAX_ITEM_QUANTITY,
      validate: {
        validator: Number.isSafeInteger,
        message: 'quantity must be a safe integer',
      },
    },
  },
  {
    timestamps: true,
  }
);

// Enforces at most one in-flight rental request per (borrower, item) pair.
transactionSchema.index(
  { borrower: 1, item: 1 },
  {
    unique: true,
    partialFilterExpression: {
      rentalStatus: {
        $in: [
          RENTAL_STATUS.PENDING_APPROVAL,
          RENTAL_STATUS.APPROVED,
          RENTAL_STATUS.ACTIVE,
          RENTAL_STATUS.RETURNED,
        ],
      },
    },
  }
);
transactionSchema.index({ borrower: 1, rentalStatus: 1, transactionTimeMs: -1 });
transactionSchema.index({ owner: 1, rentalStatus: 1, transactionTimeMs: -1 });
transactionSchema.index({ item: 1, rentalStatus: 1 });

export const Transaction =
  mongoose.models.Transaction || mongoose.model('Transaction', transactionSchema);
