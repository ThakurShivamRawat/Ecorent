import {
  addItem,
  deleteItem,
  displayItem,
  displayMyItems,
  searchItems,
  updateItem,
} from '../services/itemService.js';
import { validateItemPayload } from '../utils/validators.js';

export function createItemController() {
  return {
    async addItem(req, res) {
      const validated = validateItemPayload(req.body, { isUpdate: false });
      const created = await addItem(req.user._id, validated);
      return res.status(201).json(created);
    },

    async displayMyItems(req, res) {
      const items = await displayMyItems(req.user._id);
      return res.status(200).json(items);
    },

    async displayItem(req, res) {
      const item = await displayItem(req.params.itemId, req.user || null);
      return res.status(200).json(item);
    },

    async updateItem(req, res) {
      const validated = validateItemPayload(req.body, { isUpdate: true });
      const updated = await updateItem(req.user._id, req.params.itemId, validated);
      return res.status(200).json(updated);
    },

    async deleteItem(req, res) {
      await deleteItem(req.user._id, req.params.itemId);
      return res.status(204).send();
    },

    async search(req, res) {
      const results = await searchItems({
        query: req.query.query,
        categoryId: req.query.categoryId,
        pincode: req.query.pincode,
      });
      return res.status(200).json(results);
    },
  };
}
