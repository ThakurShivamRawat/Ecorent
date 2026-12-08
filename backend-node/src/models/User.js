import mongoose from 'mongoose';

export const USER_ROLES = Object.freeze({
  USER: 'ROLE_USER',
  ADMIN: 'ROLE_ADMIN',
});

export const USER_ACCOUNT_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  DELETED: 'DELETED',
});

export const AADHAAR_STATUS = Object.freeze({
  VERIFIED: 'VERIFIED',
  NOT_VERIFIED: 'NOT_VERIFIED',
});

const userSchema = new mongoose.Schema(
  {
    userFullName: {
      type: String,
      required: true,
      trim: true,
    },
    // Stored only when verified without field-level encryption at rest; excluded by default via select: false.
    userAadhaar: {
      type: String,
      match: /^\d{12}$/,
      select: false,
    },
    // Excluded by default; login handlers explicitly opt in with .select('+userPassword').
    userPassword: {
      type: String,
      required: true,
      select: false,
    },
    // Date-only canonical YYYY-MM-DD string (matches LocalDate serialization for <input type="date">).
    userDob: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    userCity: {
      type: String,
      required: true,
      trim: true,
    },
    userState: {
      type: String,
      required: true,
      trim: true,
    },
    userPincode: {
      type: String,
      required: true,
      match: /^[0-9]{6}$/,
    },
    phoneNumber: {
      type: String,
      required: true,
      match: /^[6-9][0-9]{9}$/,
    },
    verificationStatus: {
      type: String,
      enum: Object.values(AADHAAR_STATUS),
      default: AADHAAR_STATUS.NOT_VERIFIED,
      required: true,
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: USER_ROLES.USER,
      required: true,
    },
    accountStatus: {
      type: String,
      enum: Object.values(USER_ACCOUNT_STATUS),
      default: USER_ACCOUNT_STATUS.ACTIVE,
      required: true,
    },
    // Coordination counter incremented inside ACID transactions to serialize against deactivation.
    rentalRequestVersion: {
      type: Number,
      default: 0,
      required: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'rentalRequestVersion must be a safe integer',
      },
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ phoneNumber: 1 }, { unique: true });
userSchema.index(
  { userAadhaar: 1 },
  {
    unique: true,
    partialFilterExpression: { userAadhaar: { $type: 'string' } },
  }
);
userSchema.index({ userPincode: 1, accountStatus: 1 });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
