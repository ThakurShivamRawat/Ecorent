import { useState, useEffect } from 'react';
import { Star, Search, Loader2, MessageSquare, Trash2, AlertTriangle, Check, X } from 'lucide-react';
import { getAllReviews, deleteReview } from '../adminReviewService';
import toast from 'react-hot-toast';

function StarRating({ rating, max = 5 }) {
  return (
      <div className="star-row">
        {Array.from({ length: max }).map((_, i) => (
            <Star key={i} size={13} className={i < rating ? 'star-filled' : 'star-empty'} fill={i < rating ? 'currentColor' : 'none'} />
        ))}
        <span className="star-num">{rating}/{max}</span>
      </div>
  );
}

const RATING_FILTERS = ['All', '5★', '4★', '3★', '2★', '1★'];

export default function ReviewsPage() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState('All');
  const [deleteId, setDeleteId] = useState(null);
  const [delLoading, setDelLoading] = useState(false);

  useEffect(() => {
    async function fetchReviews() {
      try {
        const res = await getAllReviews();
        setReviews(res.data);
      } catch {
        toast.error('Failed to load reviews.');
      } finally {
        setLoading(false);
      }
    }
    fetchReviews();
  }, []);

  async function handleDelete(reviewId) {
    setDelLoading(true);
    try {
      await deleteReview(reviewId);
      setReviews(prev => prev.filter(r => r.reviewId !== reviewId));
      setDeleteId(null);
      toast.success('Review deleted.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete review.');
    } finally {
      setDelLoading(false);
    }
  }

  const filtered = reviews.filter(r => {
    const q = search.toLowerCase();
    const matchSearch =
        (r.reviewId || '').toString().toLowerCase().includes(q) ||
        (r.reviewerName || '').toLowerCase().includes(q) ||
        (r.comment || '').toLowerCase().includes(q);
    const matchRating = ratingFilter === 'All' || r.rating === parseInt(ratingFilter);
    return matchSearch && matchRating;
  });

  const avgRating = reviews.length
      ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : '–';

  return (
      <div className="page-content">
        <div className="page-header">
          <div><h1 className="page-title">Reviews</h1><p className="page-subtitle">View and moderate all user reviews</p></div>
          <div className="review-header-pills">
            <div className="count-pill"><MessageSquare size={13} /> {reviews.length} total</div>
            <div className="count-pill"><Star size={13} /> Avg {avgRating}</div>
          </div>
        </div>

        <div className="search-bar-wrapper">
          <Search size={16} className="search-icon" />
          <input id="review-search" type="text" placeholder="Search by reviewer or comment…" value={search} onChange={e => setSearch(e.target.value)} className="search-input" />
        </div>

        <div className="review-filters">
          <div className="filter-group-labeled">
            <span className="filter-group-label"><Star size={12} /> Rating</span>
            <div className="status-filter-group">
              {RATING_FILTERS.map(f => (
                  <button key={f} onClick={() => setRatingFilter(f === 'All' ? 'All' : parseInt(f))}
                          className={`filter-btn ${ratingFilter === (f === 'All' ? 'All' : parseInt(f)) ? 'filter-btn-active' : ''}`}>
                    {f}
                  </button>
              ))}
            </div>
          </div>
        </div>

        <div className="section-card">
          {loading ? (
              <div className="table-loading"><Loader2 size={28} className="spin" /><p>Loading reviews…</p></div>
          ) : filtered.length === 0 ? (
              <div className="table-empty"><MessageSquare size={32} /><p>No reviews match your filters.</p></div>
          ) : (
              <div className="table-wrapper">
                <table className="admin-table">
                  <thead><tr><th>#</th><th>Reviewer</th><th>Item</th><th>Rating</th><th>Comment</th><th style={{textAlign:'right'}}>Actions</th></tr></thead>
                  <tbody>
                  {filtered.map((r, idx) => (
                      <tr key={r.reviewId} className={deleteId === r.reviewId ? 'row-danger' : ''}>
                        <td className="row-num">{idx+1}</td>
                        <td>
                          <div className="reviewer-cell">
                            <div className="reviewer-avatar">{(r.reviewerName||'?')[0].toUpperCase()}</div>
                            <span>{r.reviewerName || r.reviewerId?.substring(0,8)}</span>
                          </div>
                        </td>
                        <td style={{fontFamily:'monospace',fontSize:'12px'}}>{r.itemId ? `${r.itemId.substring(0,8)}…` : '—'}</td>
                        <td><StarRating rating={r.rating} /></td>
                        <td className="review-comment-cell"><p className="review-comment-text">{r.comment || '—'}</p></td>
                        <td>
                          {deleteId === r.reviewId ? (
                              <div className="confirm-row">
                                <AlertTriangle size={14} className="warn-icon" />
                                <button className="btn-icon-danger" disabled={delLoading} onClick={() => handleDelete(r.reviewId)}>
                                  {delLoading ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                                </button>
                                <button className="btn-icon-cancel" onClick={() => setDeleteId(null)}><X size={13} /></button>
                              </div>
                          ) : (
                              <div className="action-row">
                                <button className="btn-icon-del" onClick={() => setDeleteId(r.reviewId)} title="Delete Review"><Trash2 size={14} /></button>
                              </div>
                          )}
                        </td>
                      </tr>
                  ))}
                  </tbody>
                </table>
              </div>
          )}
        </div>
        {!loading && <p className="helper-text"><MessageSquare size={12} /> {filtered.length} of {reviews.length} review{reviews.length!==1?'s':''} shown</p>}
      </div>
  );
}