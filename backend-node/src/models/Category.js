import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema(
  {
    categoryName: {
      type: String,
      required: true,
      trim: true,
    },
    categoryImageUrl: {
      type: String,
      default: '',
    },
    // Coordination counter incremented by addItem/updateItem inside ACID transactions
    // to serialize against deleteCategory.
    categoryVersion: {
      type: Number,
      default: 0,
      required: true,
      validate: {
        validator: Number.isSafeInteger,
        message: 'categoryVersion must be a safe integer',
      },
    },
  },
  {
    timestamps: true,
  }
);

// Case-insensitive unique index prevents "Cameras" vs "cameras" duplicates.
categorySchema.index(
  { categoryName: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

export const Category = mongoose.models.Category || mongoose.model('Category', categorySchema);
