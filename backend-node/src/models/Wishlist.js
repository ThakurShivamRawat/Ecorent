import mongoose from 'mongoose';

const wishlistSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Guarantees at most one wishlist record per (user, item) pair even under concurrent toggles.
wishlistSchema.index({ user: 1, item: 1 }, { unique: true });
wishlistSchema.index({ user: 1, createdAt: -1 });

export const Wishlist = mongoose.models.Wishlist || mongoose.model('Wishlist', wishlistSchema);
