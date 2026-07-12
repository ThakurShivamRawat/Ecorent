import { useState, useEffect } from 'react';
import { getBorrowerHistory, payTransaction, activateTransaction, cancelBorrowerTransaction } from '../api/transactionService';
import { submitReview } from '../api/reviewService';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';

const STATUS_COLORS = {
  PENDING_APPROVAL: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20',
  APPROVED: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  ACTIVE: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
  RETURNED: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  REJECTED: 'bg-red-500/10 text-red-400 border-red-500/20',
  CLOSED: 'bg-gray-500/10 text-gray-400 border-gray-500/20',
};

const STATUS_LABELS = {
  PENDING_APPROVAL: 'PENDING',
  APPROVED: 'APPROVED',
  ACTIVE: 'ACTIVE',
  RETURNED: 'RETURNED',
  REJECTED: 'REJECTED',
  CLOSED: 'COMPLETED',
};

function StarPicker({ value, onChange }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((s) => (
        <button type="button" key={s} onClick={() => onChange(s)}
          className={`text-xl transition-colors ${s <= value ? 'text-amber-400' : 'text-gray-200 hover:text-amber-300'}`}>
          ★
        </button>
      ))}
    </div>
  );
}

function ReviewForm({ tx, onDone }) {
  const [form, setForm] = useState({ rating: 5, comment: '' });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await submitReview({ transactionId: tx.transactionId, ...form });
      toast.success('Review submitted!');
      onDone();
    } catch {
      // interceptor handles
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-3 p-3 bg-gray-800/50 rounded-xl border border-gray-700 space-y-2">
      <StarPicker value={form.rating} onChange={(r) => setForm(f => ({ ...f, rating: r }))} />
      <textarea rows={2} placeholder="Share your experience…"
        value={form.comment} onChange={(e) => setForm(f => ({ ...f, comment: e.target.value }))}
        className="w-full px-3 py-2 bg-gray-900/50 border border-gray-700 rounded-lg text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 resize-none"
      />
      <button type="submit" disabled={saving}
        className="px-4 py-1.5 bg-cyan-600 text-white text-xs font-medium rounded-lg hover:bg-cyan-500 hover:scale-[1.02] active:scale-95 disabled:opacity-60 disabled:hover:scale-100 transition-all flex items-center gap-1.5">
        {saving && <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />}
        Submit Review
      </button>
    </form>
  );
}

export default function HistoryPage() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [reviewingId, setReviewingId] = useState(null);

  const load = () => {
    setLoading(true);
    getBorrowerHistory()
      .then((r) => setTransactions(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const doAction = async (fn, id, label) => {
    setActionLoading(id + label);
    try {
      await fn(id);
      toast.success(`${label} done!`);
      load();
    } catch (err) {
      // interceptor handles toast
    } finally {
      setActionLoading(null);
    }
  };

  const fmtDate = (d) => d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const btnBase = 'px-3 py-1.5 text-xs font-medium rounded-lg border transition-all disabled:opacity-50';

  // Sort: terminal statuses (CLOSED, REJECTED) go to bottom
  const TERMINAL = ['CLOSED', 'REJECTED'];
  const sorted = [...transactions].sort((a, b) => {
    const aTerminal = TERMINAL.includes(a.rentalStatus);
    const bTerminal = TERMINAL.includes(b.rentalStatus);
    if (aTerminal !== bTerminal) return aTerminal ? 1 : -1;
    return 0;
  });

  return (
    <div className="page-wrapper max-w-5xl mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-100">My Rentals</h1>
        <p className="text-sm text-gray-400 mt-1">All your rental transactions as a borrower</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-cyan-500 border-t-transparent" />
        </div>
      ) : transactions.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          <p className="text-lg font-medium">No rental history yet</p>
          <p className="text-sm mt-1">
            <Link to="/" className="text-cyan-500 hover:underline">Browse items</Link> to get started
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map((tx) => (
            <div key={tx.transactionId} className="bg-gray-800 border border-gray-700 rounded-xl p-5 hover:border-cyan-500/50 transition-colors">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link to={`/item/${tx.itemId}`} className="font-semibold text-gray-100 hover:text-cyan-400 transition-colors line-clamp-1">
                      {tx.itemName}
                    </Link>
                    <span className={`px-2.5 py-0.5 text-xs font-medium rounded-full border ${STATUS_COLORS[tx.rentalStatus] || ''}`}>
                      {STATUS_LABELS[tx.rentalStatus] || tx.rentalStatus}
                    </span>
                    {tx.paymentStatus === 'PAID' && tx.rentalStatus === 'APPROVED' && (
                      <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        PAID
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-400 mt-1">
                    Qty: {tx.quantity}
                    {' · '}Total: ₹{tx.totalCost}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {fmtDate(tx.rentTime)} → {fmtDate(tx.returnTime)}
                  </p>
                </div>

                <div className="flex gap-2 flex-wrap">
                  {tx.rentalStatus === 'APPROVED' && tx.paymentStatus === 'UNPAID' && (
                    <button onClick={() => doAction(payTransaction, tx.transactionId, 'Pay')}
                      disabled={actionLoading === tx.transactionId + 'Pay'}
                      className={`${btnBase} bg-cyan-600 border-cyan-600 text-white hover:bg-cyan-500 hover:scale-[1.02] active:scale-95 disabled:hover:scale-100`}>
                      Pay Now
                    </button>
                  )}
                  {tx.rentalStatus === 'APPROVED' && tx.paymentStatus === 'PAID' && (
                    <button onClick={() => doAction(activateTransaction, tx.transactionId, 'Activate')}
                      disabled={actionLoading === tx.transactionId + 'Activate'}
                      className={`${btnBase} bg-blue-600 border-blue-600 text-white hover:bg-blue-500 hover:scale-[1.02] active:scale-95 disabled:hover:scale-100`}>
                      Activate Rental
                    </button>
                  )}
                  {(tx.rentalStatus === 'PENDING_APPROVAL' || (tx.rentalStatus === 'APPROVED' && tx.paymentStatus === 'UNPAID')) && (
                    <button onClick={() => doAction(cancelBorrowerTransaction, tx.transactionId, 'Cancel')}
                      disabled={actionLoading === tx.transactionId + 'Cancel'}
                      className={`${btnBase} bg-gray-800 border-red-500/30 text-red-400 hover:bg-red-500/10 hover:scale-[1.02] active:scale-95 disabled:hover:scale-100`}>
                      Cancel Request
                    </button>
                  )}
                  {(tx.rentalStatus === 'RETURNED' || tx.rentalStatus === 'CLOSED') && (
                    <button onClick={() => setReviewingId(reviewingId === tx.transactionId ? null : tx.transactionId)}
                      className={`${btnBase} bg-gray-800 border-gray-700 text-gray-300 hover:border-cyan-500 hover:text-cyan-400 hover:scale-[1.02] active:scale-95`}>
                      {reviewingId === tx.transactionId ? 'Cancel' : 'Leave Review'}
                    </button>
                  )}
                </div>
              </div>

              {/* Inline review form */}
              {reviewingId === tx.transactionId && (
                <ReviewForm tx={tx} onDone={() => { setReviewingId(null); load(); }} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
