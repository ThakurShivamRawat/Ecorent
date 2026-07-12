import { useState, useEffect } from 'react';
import { getWishlist } from '../api/wishlistService';
import { toggleWishlist } from '../api/wishlistService';
import { useWishlist } from '../context/WishlistContext';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';

export default function WishlistPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState(null);
  const { refreshWishlist } = useWishlist();

  const load = () => {
    setLoading(true);
    getWishlist()
      .then((r) => setItems(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleRemove = async (itemId) => {
    setRemoving(itemId);
    try {
      await toggleWishlist(itemId);
      toast.success('Removed from wishlist');
      setItems((prev) => prev.filter((i) => i.itemId !== itemId));
      await refreshWishlist();
    } catch {
      // interceptor handles
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div className="page-wrapper max-w-5xl mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-100">My Wishlist</h1>
        <p className="text-sm text-gray-400 mt-1">{items.length} saved item{items.length !== 1 ? 's' : ''}</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-cyan-500 border-t-transparent" />
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          <svg className="w-16 h-16 mx-auto mb-4 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1}
              d="M4.318 6.318a4.5 4.5 0 016.364 0L12 7.636l1.318-1.318a4.5 4.5 0 116.364 6.364L12 20.364l-7.682-7.682a4.5 4.5 0 010-6.364z" />
          </svg>
          <p className="text-lg font-medium">Your wishlist is empty</p>
          <p className="text-sm mt-1">
            <Link to="/" className="text-cyan-500 hover:underline">Browse items</Link> and save the ones you love
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {items.map((item) => (
            <div key={item.itemId} className="bg-gray-800 border border-gray-700 rounded-xl overflow-hidden hover:border-cyan-500 hover:shadow-lg hover:shadow-cyan-500/10 hover:-translate-y-1 transition-all group">
              <Link to={`/item/${item.itemId}`}>
                <div className="aspect-video bg-gray-900 overflow-hidden">
                  {item.imageURl ? (
                    <img src={item.imageURl} alt={item.itemName}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                      onError={(e) => { e.target.style.display = 'none'; }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-700">
                      <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1}
                          d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                  )}
                </div>
              </Link>
              <div className="p-4">
                <Link to={`/item/${item.itemId}`}>
                  <h3 className="font-semibold text-gray-100 line-clamp-1 group-hover:text-cyan-400 transition-colors">{item.itemName}</h3>
                </Link>
                <div className="flex items-center justify-between mt-3">
                  <div>
                    <span className="text-cyan-500 font-semibold text-sm">₹{item.pricePerDay}/day</span>
                    {item.securityDeposit && <span className="block text-[10px] text-amber-500 font-medium leading-none mt-1">+ ₹{item.securityDeposit} dep.</span>}
                  </div>
                  <button onClick={() => handleRemove(item.itemId)} disabled={removing === item.itemId}
                    className="text-xs text-red-400 hover:text-red-500 transition-colors disabled:opacity-50">
                    {removing === item.itemId ? '…' : 'Remove'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
