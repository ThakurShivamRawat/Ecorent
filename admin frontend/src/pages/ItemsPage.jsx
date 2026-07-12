import { useState, useEffect } from 'react';
import { Package, Search, Trash2, AlertTriangle, Check, X, Loader2 } from 'lucide-react';
import { getAllItems, deleteItem } from '../adminService';
import toast from 'react-hot-toast';

const STATUS_BADGE = {
  AVAILABLE:    'badge-green',
  NOTAVAILABLE: 'badge-yellow',
  DELETED:      'badge-red',
};

export default function ItemsPage() {
  const [items, setItems]   = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  async function loadItems() {
    setLoading(true);
    try {
      const data = await getAllItems();
      setItems(data);
    } catch (err) {
      toast.error('Failed to load items.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadItems();
  }, []);

  async function handleDelete(itemId) {
    setActionLoading(true);
    try {
      await deleteItem(itemId);
      setItems(prev => prev.map(i =>
          i.itemId === itemId ? { ...i, itemStatus: 'DELETED' } : i
      ));
      setDeleteId(null);
      toast.success('Item deleted successfully.');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to delete item.';
      toast.error(msg);
    } finally {
      setActionLoading(false);
    }
  }

  const filtered = items.filter(i => {
    const term = search.toLowerCase();
    const ownerName = i.owner?.ownerName || i.owner?.userFullName || '';

    return (
        (i.itemName || '').toLowerCase().includes(term) ||
        ownerName.toLowerCase().includes(term) ||
        (i.categorySet || []).some(c => (c.categoryName || '').toLowerCase().includes(term))
    );
  });

  return (
      <div className="page-content">
        <div className="page-header">
          <div>
            <h1 className="page-title">Items</h1>
            <p className="page-subtitle">All listed rental items on the platform</p>
          </div>
          <div className="count-pill">{items.length} total</div>
        </div>

        <div className="search-bar-wrapper">
          <Search size={16} className="search-icon" />
          <input
              id="item-search"
              type="text"
              placeholder="Search by item name, owner, or category…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="search-input"
          />
        </div>

        <div className="section-card">
          {loading ? (
              <div className="table-loading"><div className="spinner-lg" /></div>
          ) : filtered.length === 0 ? (
              <div className="table-empty"><Package size={32} /><p>No items found.</p></div>
          ) : (
              <div className="table-wrapper">
                <table className="admin-table">
                  <thead>
                  <tr>
                    <th>#</th>
                    <th>Image</th>
                    <th>Item Name</th>
                    <th>Owner</th>
                    <th>Price / Day</th>
                    <th>Qty</th>
                    <th>Categories</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                  </thead>
                  <tbody>
                  {filtered.map((item, idx) => {
                    const ownerName = item.owner?.ownerName || item.owner?.userFullName || '—';
                    const ownerInitial = ownerName !== '—' ? ownerName[0].toUpperCase() : '?';

                    return (
                        <tr key={item.itemId} className={deleteId === item.itemId ? 'row-danger' : ''}>
                          <td className="row-num">{idx + 1}</td>
                          <td>
                            {item.imageURl ? (
                                <img src={item.imageURl} alt={item.itemName} className="cat-thumb" />
                            ) : (
                                <div className="cat-thumb-empty" title="No image">
                                  <Package size={14} />
                                </div>
                            )}
                          </td>
                          <td className="item-name-cell">{item.itemName || '—'}</td>

                          {/* FIXED: Uses the exact same CSS classes as the UsersPage */}
                          <td className="user-name-cell">
                            <div className="user-avatar">{ownerInitial}</div>
                            {ownerName}
                          </td>

                          <td className="amount">₹{(item.pricePerDay || 0)}/day</td>
                          <td>{item.itemQuantity ?? '—'}</td>
                          <td>
                            <div className="tags-row">
                              {(item.categorySet || []).map(c => (
                                  <span key={c.categoryId} className="badge badge-indigo">{c.categoryName}</span>
                              ))}
                            </div>
                          </td>
                          <td>
                        <span className={`badge ${STATUS_BADGE[item.itemStatus] || 'badge-gray'}`}>
                          {item.itemStatus || '—'}
                        </span>
                          </td>
                          <td>
                            {deleteId === item.itemId ? (
                                <div className="confirm-row">
                                  <AlertTriangle size={14} className="warn-icon" />
                                  <span className="confirm-text">Delete?</span>
                                  <button
                                      className="btn-icon-danger"
                                      disabled={actionLoading}
                                      onClick={() => handleDelete(item.itemId)}
                                  >
                                    {actionLoading ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                                  </button>
                                  <button className="btn-icon-cancel" onClick={() => setDeleteId(null)}>
                                    <X size={13} />
                                  </button>
                                </div>
                            ) : (
                                <div className="action-row">
                                  {item.itemStatus !== 'DELETED' && (
                                      <button
                                          className="btn-icon-del"
                                          onClick={() => setDeleteId(item.itemId)}
                                          title="Delete Item"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                  )}
                                </div>
                            )}
                          </td>
                        </tr>
                    );
                  })}
                  </tbody>
                </table>
              </div>
          )}
        </div>
      </div>
  );
}