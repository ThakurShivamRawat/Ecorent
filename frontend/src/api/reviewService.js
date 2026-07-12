// ─── reviewService.js — Real API ──────────────────────────────────────────────
import api from './axiosConfig';

// Submit review (for both borrower and owner — backend determines reviewee)
export const submitReview = (data) =>
  api.post('/api/reviews/add', {
    transactionId: data.transactionId,
    rating: data.rating,
    comment: data.comment,
  });

// Alias for owner reviews — same endpoint, backend auto-detects role
export const submitOwnerReview = submitReview;

// Get reviews about a specific user (for reputation)
export const getUserReputation = (userId) =>
  api.get(`/api/reviews/user/${userId}`);

// Get reviews for a specific item
export const getItemReviews = (itemId) =>
  api.get(`/api/reviews/item/${itemId}`);

// Delete own review
export const deleteReview = (reviewId) =>
  api.delete(`/api/reviews/delete/${reviewId}`);
