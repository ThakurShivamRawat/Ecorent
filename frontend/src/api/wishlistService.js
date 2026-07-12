// ─── wishlistService.js — Real API ────────────────────────────────────────────
import api from './axiosConfig';

export const toggleWishlist = (itemId) =>
  api.post(`/api/wishlist/toggle/${itemId}`);

export const getWishlist = () =>
  api.get('/api/wishlist');
