import { getUserWishlist, toggleWishlistItem } from '../services/wishlistService.js';

export function createWishlistController() {
  return {
    async toggle(req, res) {
      await toggleWishlistItem(req.user._id, req.params.itemId);
      return res.status(200).send();
    },

    async getWishlist(req, res) {
      const items = await getUserWishlist(req.user._id);
      return res.status(200).json(items);
    },
  };
}
