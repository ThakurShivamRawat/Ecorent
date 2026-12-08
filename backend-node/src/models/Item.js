import mongoose from 'mongoose';

export const ITEM_STATUS = Object.freeze({
  AVAILABLE: 'AVAILABLE',
  NOTAVAILABLE: 'NOTAVAILABLE',
  DELETED: 'DELETED',
});

export const MAX_ITEM_QUANTITY = 10_000;
export const MAX_PRICE_PER_DAY_PAISE = 100_000_000; // ₹10,00,000 / day
export const MAX_SECURITY_DEPOSIT_PAISE = 1_000_000_000; // ₹1,00,00,000

const itemSchema = new mongoose.Schema(
  {
    itemName: {
      type: String,
      required: true,
      trim: true,
    },
    itemDescription: {
      type: String,
      default: '',
    },
    // Exact field name consumed by both React frontends.
    imageURl: {
      type: String,
      default: '',
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    ownerSnapshot: {
      ownerName: { type: String, default: '' },
      userCity: { type: String, default: '' },
      userState: { type: String, default: '' },
      userPincode: { type: String, default: '' },
      accountStatus: {
        type: String,
        enum: ['ACTIVE', 'DELETED'],
        default: 'ACTIVE',
      },
    },
    status: {
      type: String,
      enum: Object.values(ITEM_STATUS),
      default: ITEM_STATUS.AVAILABLE,
      required: true,
    },
    categorySet: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Category',
      },
    ],
    itemQuantity: {
      type: Number,
      required: true,
      min: 0,
      max: MAX_ITEM_QUANTITY,
      validate: {
        validator: Number.isSafeInteger,
        message: 'itemQuantity must be a safe integer',
      },
    },
    // Internal invariant counter: itemQuantity + outstandingQuantity <= 10,000.
    outstandingQuantity: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      max: MAX_ITEM_QUANTITY,
      validate: {
        validator: Number.isSafeInteger,
        message: 'outstandingQuantity must be a safe integer',
      },
    },
    // Financial amounts stored in safe-integer paise (BSON Double validated as safe integer).
    pricePerDayPaise: {
      type: Number,
      required: true,
      min: 100,
      max: MAX_PRICE_PER_DAY_PAISE,
      validate: {
        validator: Number.isSafeInteger,
        message: 'pricePerDayPaise must be a safe integer',
      },
    },
    securityDepositPaise: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      max: MAX_SECURITY_DEPOSIT_PAISE,
      validate: {
        validator: Number.isSafeInteger,
        message: 'securityDepositPaise must be a safe integer',
      },
    },
    // Coordination counters incremented inside ACID transactions (never mutates itemQuantity).
    bookingVersion: {
      type: Number,
      default: 0,
      required: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'bookingVersion must be a safe integer',
      },
    },
    wishlistVersion: {
      type: Number,
      default: 0,
      required: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'wishlistVersion must be a safe integer',
      },
    },
  },
  {
    timestamps: true,
  }
);

itemSchema.index({ status: 1, 'ownerSnapshot.accountStatus': 1, 'ownerSnapshot.userPincode': 1 });
itemSchema.index({ owner: 1, status: 1 });
itemSchema.index({ categorySet: 1, status: 1 });

export const Item = mongoose.models.Item || mongoose.model('Item', itemSchema);
