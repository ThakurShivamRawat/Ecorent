import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getWishlist } from '../api/wishlistService';
import { useAuth } from './AuthContext';

const WishlistContext = createContext(null);

export function WishlistProvider({ children }) {
  const { token } = useAuth();
  const [wishlistCount, setWishlistCount] = useState(0);
  const [wishlistIds, setWishlistIds] = useState(new Set());

  const refreshWishlist = useCallback(async () => {
    if (!token) {
      setWishlistCount(0);
      setWishlistIds(new Set());
      return;
    }
    try {
      const res = await getWishlist();
      const items = res.data || [];
      setWishlistCount(items.length);
      setWishlistIds(new Set(items.map((item) => item.itemId)));
    } catch {
      // Silently fail
    }
  }, [token]);

  useEffect(() => {
    refreshWishlist();
  }, [refreshWishlist]);

  const isWishlisted = useCallback(
    (itemId) => wishlistIds.has(itemId),
    [wishlistIds]
  );

  return (
    <WishlistContext.Provider
      value={{ wishlistCount, wishlistIds, isWishlisted, refreshWishlist }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used inside <WishlistProvider>');
  return ctx;
}
