import {
  createCategory,
  deleteCategory,
  getAllCategories,
  updateCategory,
} from '../services/categoryService.js';
import { validateCategoryPayload } from '../utils/validators.js';

export function createCategoryController() {
  return {
    async listAllCategories(_req, res) {
      const categories = await getAllCategories();
      return res.status(200).json(categories);
    },

    async addCategory(req, res) {
      const validated = validateCategoryPayload(req.body);
      const saved = await createCategory(validated);
      return res.status(201).json(saved);
    },

    async updateCategory(req, res) {
      const validated = validateCategoryPayload(req.body);
      const updated = await updateCategory(req.params.id, validated);
      return res.status(200).json(updated);
    },

    async deleteCategory(req, res) {
      await deleteCategory(req.params.id);
      return res.status(204).send();
    },
  };
}
