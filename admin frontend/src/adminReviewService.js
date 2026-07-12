// ─── adminReviewService.js ────────────────────────────────────────────────
import api from './adminApi';

// Fetches ALL reviews directly from the centralized AdminController
export async function getAllReviews() {
  return await api.get('/admin/reviews');
}

// Uses the existing delete endpoint in AdminController
export async function deleteReview(reviewId) {
  return await api.delete(`/admin/reviews/${reviewId}`);
}