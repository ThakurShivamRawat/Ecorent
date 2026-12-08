import {
  adminDeactivateUser,
  adminDeleteItem,
  adminDeleteReview,
  getAdminStats,
  getAllAdminItems,
  getAllAdminReviews,
  getAllAdminTransactions,
  getAllAdminUsers,
} from '../services/adminService.js';

export function createAdminController() {
  return {
    async getStats(_req, res) {
      const stats = await getAdminStats();
      return res.status(200).json(stats);
    },

    async getAllUsers(_req, res) {
      const users = await getAllAdminUsers();
      return res.status(200).json(users);
    },

    async deactivateUser(req, res) {
      await adminDeactivateUser(req.user._id.toString(), req.params.userId);
      return res.status(204).send();
    },

    async getAllItems(_req, res) {
      const items = await getAllAdminItems();
      return res.status(200).json(items);
    },

    async deleteItem(req, res) {
      await adminDeleteItem(req.params.itemId);
      return res.status(204).send();
    },

    async getAllTransactions(_req, res) {
      const txs = await getAllAdminTransactions();
      return res.status(200).json(txs);
    },

    async getAllReviews(_req, res) {
      const reviews = await getAllAdminReviews();
      return res.status(200).json(reviews);
    },

    async deleteReview(req, res) {
      await adminDeleteReview(req.params.reviewId);
      return res.status(204).send();
    },
  };
}
