import { useState, useEffect } from 'react';
import {
  LayoutDashboard, Tag, Users, Package, ArrowRightLeft,
} from 'lucide-react';
import { getAdminStats, getAllTransactions } from '../adminService';

const STATUS_COLORS = {
  CLOSED:            'badge-green',
  ACTIVE:            'badge-blue',
  APPROVED:          'badge-indigo',
  PENDING_APPROVAL:  'badge-yellow',
  RETURNED:          'badge-gray',
  REJECTED:          'badge-red',
};

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [recentTx, setRecentTx] = useState([]);

  useEffect(() => {
    async function load() {
      try {
        const [statsData, txData] = await Promise.all([
          getAdminStats(),
          getAllTransactions(),
        ]);
        setStats(statsData);
        setRecentTx(txData.slice(0, 5));
      } catch (err) {
        console.error('Failed to load dashboard:', err);
      }
    }
    load();
  }, []);

  if (!stats) {
    return (
      <div className="dash-loading">
        <div className="spinner-lg" />
        <p>Loading dashboard…</p>
      </div>
    );
  }

  const cards = [
    { label: 'Total Users',       value: stats.totalUsers,        sub: 'Registered accounts',        icon: <Users size={22} />,          color: 'card-blue'   },
    { label: 'Listed Items',      value: stats.totalItems,        sub: 'All marketplace items',      icon: <Package size={22} />,        color: 'card-violet' },
    { label: 'Transactions',      value: stats.totalTransactions, sub: 'All rental transactions',    icon: <ArrowRightLeft size={22} />, color: 'card-orange' },
  ];

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Platform overview at a glance</p>
        </div>
        <div className="page-badge">
          <span className="dot-live" />
          Live · Production
        </div>
      </div>

      {/* Stat Cards */}
      <div className="stat-grid">
        {cards.map(c => (
          <div key={c.label} className={`stat-card ${c.color}`}>
            <div className="stat-icon">{c.icon}</div>
            <div className="stat-body">
              <p className="stat-value">{c.value}</p>
              <p className="stat-label">{c.label}</p>
              <p className="stat-sub">{c.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Transactions */}
      <div className="section-card">
        <div className="section-header">
          <h2 className="section-title">
            <ArrowRightLeft size={18} />
            Recent Transactions
          </h2>
        </div>
        <div className="table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Transaction ID</th>
                <th>Item</th>
                <th>Borrower</th>
                <th>Amount</th>
                <th>Rent Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recentTx.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No transactions yet.</td></tr>
              ) : (
                recentTx.map(tx => (
                  <tr key={tx.transactionId}>
                    <td className="tx-id">{tx.transactionId?.substring(0, 8)}…</td>
                    <td>{tx.itemName || '—'}</td>
                    <td>{tx.borrowerId?.substring(0, 8) || '—'}…</td>
                    <td className="amount">₹{(tx.totalCost || 0).toLocaleString()}</td>
                    <td>{tx.rentTime ? new Date(tx.rentTime).toLocaleDateString() : '—'}</td>
                    <td>
                      <span className={`badge ${STATUS_COLORS[tx.rentalStatus] || 'badge-gray'}`}>
                        {tx.rentalStatus || '—'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
