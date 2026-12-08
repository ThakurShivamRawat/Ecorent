import mongoose from 'mongoose';

export const MAX_REVIEW_COMMENT_LENGTH = 2000;

const reviewSchema = new mongoose.Schema(
  {
    comment: {
      type: String,
      default: '',
      trim: true,
      maxlength: MAX_REVIEW_COMMENT_LENGTH,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isSafeInteger,
        message: 'rating must be an integer between 1 and 5',
      },
    },
    reviewer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
    transaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transaction',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Enforces at most one review per (reviewer, transaction) pair;
// combined with borrower/owner authorization, at most 2 reviews can exist per transaction.
reviewSchema.index({ reviewer: 1, transaction: 1 }, { unique: true });
reviewSchema.index({ item: 1, createdAt: -1 });
reviewSchema.index({ transaction: 1 });

export const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);
