import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getPublicItemDetails } from '../api/itemService';
import { getItemReviews } from '../api/reviewService';
import { toggleWishlist } from '../api/wishlistService';
import { rentItem } from '../api/transactionService';
import { useWishlist } from '../context/WishlistContext';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

function StarRating({ rating }) {
  return (
      <span className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => (
          <svg key={s} className={`w-4 h-4 ${s <= rating ? 'text-amber-400' : 'text-gray-200'}`} fill="currentColor" viewBox="0 0 20 20">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
      ))}
    </span>
  );
}

function toBackendDateTime(val) {
  if (!val) return '';
  return val.length === 16 ? `${val}:00` : val;
}

function nowStr() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export default function ItemDetailPage() {
  const { itemId } = useParams();
  const { token } = useAuth();
  const { isWishlisted, refreshWishlist } = useWishlist();

  const [item, setItem] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  const [rentForm, setRentForm] = useState({ rentTime: '', returnTime: '', quantity: 1 });
  const [renting, setRenting] = useState(false);
  const [wishlisting, setWishlisting] = useState(false);

  useEffect(() => {
    Promise.all([
      getPublicItemDetails(itemId),
      getItemReviews(itemId),
    ])
        .then(([itemRes, reviewRes]) => {
          setItem(itemRes.data);
          setReviews(reviewRes.data || []);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
  }, [itemId]);

  const handleWishlist = async () => {
    if (!token) { toast.error('Please login to save items.'); return; }
    setWishlisting(true);
    try {
      await toggleWishlist(itemId);
      await refreshWishlist();
      toast.success(isWishlisted(itemId) ? 'Removed from wishlist' : 'Added to wishlist');
    } catch {
      // Interceptor handles
    } finally {
      setWishlisting(false);
    }
  };

  const handleRent = async (e) => {
    e.preventDefault();
    if (!token) { toast.error('Please login to rent items.'); return; }
    if (!rentForm.rentTime || !rentForm.returnTime) {
      toast.error('Please select rent and return times.');
      return;
    }
    const rentT = toBackendDateTime(rentForm.rentTime);
    const returnT = toBackendDateTime(rentForm.returnTime);
    if (new Date(returnT) <= new Date(rentT)) {
      toast.error('Return time must be after rent time.');
      return;
    }
    setRenting(true);
    try {
      await rentItem({ itemId, rentTime: rentT, returnTime: returnT, quantity: Number(rentForm.quantity) });
      toast.success('Rental request submitted!');
      setRentForm({ rentTime: '', returnTime: '', quantity: 1 });
    } catch (err) {
      if (err?.userMessage) toast.error(err.userMessage);
    } finally {
      setRenting(false);
    }
  };

  if (loading) {
    return (
        <div className="page-wrapper flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-cyan-500 border-t-transparent" />
        </div>
    );
  }

  if (!item) {
    return (
        <div className="page-wrapper max-w-4xl mx-auto px-4 py-16 text-center text-gray-500">
          <p className="text-lg font-medium">Item not found.</p>
          <Link to="/" className="text-cyan-500 text-sm mt-2 inline-block hover:underline">Go Home</Link>
        </div>
    );
  }

  const wishlisted = isWishlisted(itemId);

  return (
      <div className="page-wrapper max-w-5xl mx-auto px-4">
        <div className="pt-8 pb-8">
          <div className="grid md:grid-cols-2 gap-8">

            <div className="rounded-2xl overflow-hidden bg-gray-900 aspect-video md:aspect-square">
              {item.imageURl ? (
                  <img src={item.imageURl} alt={item.itemName} className="w-full h-full object-contain" />
              ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">
                    <svg className="w-20 h-20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1}
                            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
              )}
            </div>

            <div className="flex flex-col gap-5">
              <div className="flex gap-2 flex-wrap">
                {item.categorySet?.map((cat) => (
                    <span key={cat.categoryId} className="px-2.5 py-1 bg-cyan-500/10 text-cyan-400 text-xs font-medium rounded-full border border-cyan-500/20">
                {cat.categoryName}
              </span>
                ))}
              </div>

              <div>
                <h1 className="text-2xl font-bold text-gray-100">{item.itemName}</h1>
                <p className="text-gray-400 text-sm mt-2 leading-relaxed">{item.itemDescription}</p>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-baseline">
                    <span className="text-3xl font-bold text-cyan-500">₹{item.pricePerDay}</span>
                    <span className="text-gray-500 text-sm ml-1">/day</span>
                  </div>
                  <p className="text-xs font-medium text-amber-500 mt-1 bg-amber-500/10 border border-amber-500/20 inline-block px-1.5 py-0.5 rounded">
                    + ₹{item.securityDeposit} Security Deposit
                  </p>
                </div>
                <button
                    onClick={handleWishlist}
                    disabled={wishlisting}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-medium transition-all hover:scale-[1.02] active:scale-95 ${
                        wishlisted
                            ? 'border-red-500/30 text-red-400 bg-red-500/10 hover:bg-red-500/20'
                            : 'border-gray-700 text-gray-400 hover:border-cyan-500 hover:text-cyan-400 bg-gray-800/50'
                    }`}
                >
                  <svg className="w-4 h-4" fill={wishlisted ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                          d="M4.318 6.318a4.5 4.5 0 016.364 0L12 7.636l1.318-1.318a4.5 4.5 0 116.364 6.364L12 20.364l-7.682-7.682a4.5 4.5 0 010-6.364z" />
                  </svg>
                  {wishlisted ? 'Saved' : 'Save'}
                </button>
              </div>

              <div className="border border-gray-700 rounded-xl p-4 bg-gray-800/50 flex justify-between items-center">
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Available</p>
                  <p className="text-sm font-medium text-gray-100">{item.itemQuantity} unit{item.itemQuantity !== 1 ? 's' : ''}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-gray-500 mb-0.5">Status</p>
                  <p className={`text-sm font-medium ${item.itemStatus === 'AVAILABLE' ? 'text-cyan-500' : 'text-amber-400'}`}>{item.itemStatus || 'AVAILABLE'}</p>
                </div>
              </div>

              {item.owner && (
                  <div className="border border-gray-700 rounded-xl p-4 bg-gray-800/50">
                    <h3 className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wider">Owner Details</h3>
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-sm font-medium text-gray-100">{item.owner.ownerName}</p>
                        <p className="text-xs text-gray-400">
                          {item.owner.userCity}, {item.owner.userState} {/* UPDATED */}
                        </p>
                      </div>
                      {item.owner.phoneNumber && (
                          <div className="text-right">
                            <p className="text-xs text-gray-500 mb-0.5">Contact</p>
                            <a href={`tel:${item.owner.phoneNumber}`} className="text-sm font-medium text-cyan-400 hover:text-cyan-300">
                              {item.owner.phoneNumber}
                            </a>
                          </div>
                      )}
                    </div>
                  </div>
              )}

              <div className="border border-gray-700 rounded-xl p-4 bg-gray-800/50">
                <h3 className="text-sm font-semibold text-gray-300 mb-3">Request Rental</h3>
                <form onSubmit={handleRent} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Rent From</label>
                      <input type="datetime-local" min={nowStr()}
                             value={rentForm.rentTime}
                             onChange={(e) => setRentForm(f => ({ ...f, rentTime: e.target.value }))}
                             className="w-full px-2.5 py-2 border border-gray-700 rounded-lg text-xs bg-gray-900 text-gray-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Return By</label>
                      <input type="datetime-local" min={rentForm.rentTime || nowStr()}
                             value={rentForm.returnTime}
                             onChange={(e) => setRentForm(f => ({ ...f, returnTime: e.target.value }))}
                             className="w-full px-2.5 py-2 border border-gray-700 rounded-lg text-xs bg-gray-900 text-gray-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Quantity (available: {item.itemQuantity})</label>
                    <input type="number" min={1} max={item.itemQuantity}
                           value={rentForm.quantity}
                           onChange={(e) => setRentForm(f => ({ ...f, quantity: e.target.value }))}
                           className="w-full px-2.5 py-2 border border-gray-700 rounded-lg text-sm bg-gray-900 text-gray-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500"
                    />
                  </div>
                  <button type="submit" disabled={renting}
                          className="w-full py-2.5 bg-cyan-600 text-white text-sm font-semibold rounded-lg hover:bg-cyan-500 hover:scale-[1.02] active:scale-95 disabled:opacity-60 disabled:hover:scale-100 transition-all flex items-center justify-center gap-2">
                    {renting && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                    {renting ? 'Submitting…' : 'Request to Rent'}
                  </button>
                </form>
              </div>
            </div>
          </div>

          <div className="mt-10">
            <h2 className="text-lg font-semibold text-gray-100 mb-4">Reviews ({reviews.length})</h2>
            {reviews.length === 0 ? (
                <p className="text-gray-500 text-sm">No reviews yet for this item.</p>
            ) : (
                <div className="space-y-4">
                  {reviews.map((r) => (
                      <div key={r.reviewId} className="bg-gray-800/50 border border-gray-700 rounded-xl p-4">
                        <div className="flex items-center gap-2 mb-2">
                          <StarRating rating={r.rating} />
                          <span className="text-xs text-gray-500 ml-auto">{r.reviewerName}</span>
                        </div>
                        <p className="text-sm text-gray-300 leading-relaxed">{r.comment}</p>
                      </div>
                  ))}
                </div>
            )}
          </div>
        </div>
      </div>
  );
}