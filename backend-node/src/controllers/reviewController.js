import { deleteReview, getItemReviews, submitReview } from '../services/reviewService.js';
import { validateReviewPayload } from '../utils/validators.js';

export function createReviewController() {
  return {
    async submitReview(req, res) {
      const validated = validateReviewPayload(req.body);
      const saved = await submitReview(req.user._id, validated);
      return res.status(201).json(saved);
    },

    async getItemReviews(req, res) {
      const list = await getItemReviews(req.params.itemId);
      return res.status(200).json(list);
    },

    async deleteReview(req, res) {
      await deleteReview(req.user._id, req.params.reviewId);
      return res.status(204).send();
    },
  };
}
