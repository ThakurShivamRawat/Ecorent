import { useState, useEffect } from 'react';
import { ArrowRightLeft, Search } from 'lucide-react';
import { getAllTransactions } from '../adminService';
import toast from 'react-hot-toast';

const STATUS_BADGE = {
  CLOSED: 'badge-green', ACTIVE: 'badge-blue', APPROVED: 'badge-indigo',
  PENDING_APPROVAL: 'badge-yellow', RETURNED: 'badge-gray', REJECTED: 'badge-red',
};

export default function TransactionsPage() {
  const [txs, setTxs] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try { setTxs(await getAllTransactions()); }
      catch { toast.error('Failed to load transactions.'); }
      finally { setLoading(false); }
    })();
  }, []);

  const statuses = ['ALL', ...new Set(txs.map(t => t.rentalStatus).filter(Boolean))];

  const filtered = txs.filter(t => {
    const q = search.toLowerCase();
    const match = (t.itemName||'').toLowerCase().includes(q) ||
      (t.borrowerId||'').toString().includes(q) ||
      (t.transactionId||'').toString().includes(q);
    return match && (statusFilter === 'ALL' || t.rentalStatus === statusFilter);
  });

  return (
    <div className="page-content">
      <div className="page-header">
        <div><h1 className="page-title">Transactions</h1><p className="page-subtitle">All rental transactions</p></div>
        <div className="count-pill">{txs.length} total</div>
      </div>
      <div className="filters-row">
        <div className="search-bar-wrapper" style={{ flex: 1 }}>
          <Search size={16} className="search-icon" />
          <input id="tx-search" type="text" placeholder="Search by item, borrower, or ID…" value={search} onChange={e => setSearch(e.target.value)} className="search-input" />
        </div>
        <div className="status-filter-group">
          {statuses.map(s => (
            <button key={s} id={`filter-${s}`} onClick={() => setStatusFilter(s)} className={`filter-btn ${statusFilter === s ? 'filter-btn-active' : ''}`}>
              {s === 'PENDING_APPROVAL' ? 'PENDING' : s}
            </button>
          ))}
        </div>
      </div>
      <div className="section-card">
        {loading ? (
          <div className="table-loading"><div className="spinner-lg" /></div>
        ) : filtered.length === 0 ? (
          <div className="table-empty"><ArrowRightLeft size={32} /><p>No transactions found.</p></div>
        ) : (
          <div className="table-wrapper">
            <table className="admin-table">
              <thead><tr><th>ID</th><th>Item</th><th>Borrower</th><th>Qty</th><th>Amount</th><th>Payment</th><th>Rent</th><th>Return</th><th>Status</th></tr></thead>
              <tbody>
                {filtered.map(tx => (
                  <tr key={tx.transactionId}>
                    <td className="tx-id">{tx.transactionId?.substring(0,8)}…</td>
                    <td>{tx.itemName||'—'}</td>
                    <td style={{fontFamily:'monospace',fontSize:'12px'}}>{tx.borrowerId ? `${tx.borrowerId.substring(0,8)}…` : '—'}</td>
                    <td>{tx.quantity||1}</td>
                    <td className="amount">₹{(tx.totalCost||0).toLocaleString()}</td>
                    <td><span className={`badge ${tx.paymentStatus==='PAID'?'badge-green':'badge-yellow'}`}>{tx.paymentStatus||'—'}</span></td>
                    <td>{tx.rentTime ? new Date(tx.rentTime).toLocaleDateString() : '—'}</td>
                    <td>{tx.returnTime ? new Date(tx.returnTime).toLocaleDateString() : '—'}</td>
                    <td><span className={`badge ${STATUS_BADGE[tx.rentalStatus]||'badge-gray'}`}>{tx.rentalStatus||'—'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!loading && <p className="helper-text">{filtered.length} transaction{filtered.length!==1?'s':''} shown</p>}
    </div>
  );
}
