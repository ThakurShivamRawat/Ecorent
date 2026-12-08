import mongoose from 'mongoose';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/AppError.js';
import { Category } from '../models/Category.js';
import { ITEM_STATUS, Item } from '../models/Item.js';
import { toCategoryDto } from '../utils/dtoMapper.js';

function assertValidObjectId(id, paramName = 'id') {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BadRequestError(
      `The parameter '${paramName}' should be of type ObjectId`,
      'Invalid Parameter Type'
    );
  }
}

export async function getAllCategories() {
  const categories = await Category.find({}).sort({ categoryName: 1 });
  return categories.map(toCategoryDto);
}

export async function createCategory({ categoryName, categoryImageUrl }) {
  const created = await Category.create({
    categoryName,
    categoryImageUrl,
  });
  return toCategoryDto(created);
}

export async function updateCategory(id, { categoryName, categoryImageUrl }) {
  assertValidObjectId(id, 'id');

  const existing = await Category.findById(id);
  if (!existing) {
    throw new NotFoundError(`Category not found with ID: ${id}`);
  }

  if (existing.categoryName.toLowerCase() !== categoryName.toLowerCase()) {
    throw new ConflictError(
      'Changing a category name is prohibited to maintain marketplace integrity. You may only update the category image or other metadata.'
    );
  }

  const updated = await Category.findByIdAndUpdate(
    id,
    { $set: { categoryImageUrl } },
    { new: true, runValidators: true }
  );

  return toCategoryDto(updated);
}

/**
 * Deletes a category atomically inside a transaction so concurrent addItem/updateItem
 * operations locking the Category document cannot create items referencing a deleted category.
 * Only non-DELETED items block category deletion.
 */
export async function deleteCategory(id, hooks = {}) {
  assertValidObjectId(id, 'id');

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (hooks.beforeFirstCoordinationWrite) {
        await hooks.beforeFirstCoordinationWrite();
      }

      const deletedCategory = await Category.findOneAndDelete({ _id: id }, { session });
      if (!deletedCategory) {
        throw new NotFoundError(`Category not found with ID: ${id}`);
      }

      const assignedItemCount = await Item.countDocuments({
        categorySet: id,
        status: { $ne: ITEM_STATUS.DELETED },
      }).session(session);

      if (assignedItemCount > 0) {
        throw new ConflictError(
          `Cannot delete category '${deletedCategory.categoryName}' because it is assigned to ${assignedItemCount} item(s).`
        );
      }
    });
  } finally {
    await session.endSession();
  }
}
