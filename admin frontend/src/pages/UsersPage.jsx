import { useState, useEffect } from 'react';
import { Users, Search, ShieldCheck, ShieldX, Trash2, AlertTriangle, Check, X, Loader2 } from 'lucide-react';
import { getAllUsers, deactivateUser } from '../adminService';
import toast from 'react-hot-toast';

const STATUS_BADGE = {
  ACTIVE:  'badge-green',
  DELETED: 'badge-red',
};

// Removed VERIFICATION_BADGE to clear the unused variable warning

export default function UsersPage() {
  const [users, setUsers]   = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [deactivateId, setDeactivateId] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    async function fetchUsers() {
      try {
        const data = await getAllUsers();
        setUsers(data);
      } catch (err) {
        toast.error('Failed to load users.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    fetchUsers();
  }, []);

  async function handleDeactivate(userId) {
    setActionLoading(true);
    try {
      await deactivateUser(userId);
      setUsers(prev => prev.map(u =>
          u.userId === userId ? { ...u, accountStatus: 'DELETED' } : u
      ));
      setDeactivateId(null);
      toast.success('User deactivated successfully.');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to deactivate user.';
      toast.error(msg);
    } finally {
      setActionLoading(false);
    }
  }

  const filtered = users.filter(u => {
    const term = search.toLowerCase();
    return (
        (u.userFullName || '').toLowerCase().includes(term) ||
        (u.phoneNumber || '').includes(term) ||
        (u.userCity || '').toLowerCase().includes(term) ||
        (u.userState || '').toLowerCase().includes(term) ||
        (u.userPincode || '').includes(term)
    );
  });

  return (
      <div className="page-content">
        <div className="page-header">
          <div>
            <h1 className="page-title">Users</h1>
            <p className="page-subtitle">View and manage registered users</p>
          </div>
          <div className="count-pill">{users.length} total</div>
        </div>

        <div className="search-bar-wrapper">
          <Search size={16} className="search-icon" />
          <input
              id="user-search"
              type="text"
              placeholder="Search by name, phone, city, state, or PIN…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="search-input"
          />
        </div>

        <div className="section-card">
          {loading ? (
              <div className="table-loading"><div className="spinner-lg" /></div>
          ) : filtered.length === 0 ? (
              <div className="table-empty"><Users size={32} /><p>No users found.</p></div>
          ) : (
              <div className="table-wrapper">
                <table className="admin-table">
                  <thead>
                  <tr>
                    <th>#</th>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Location</th>
                    <th>Date of Birth</th>
                    <th>Verification</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                  </thead>
                  <tbody>
                  {filtered.map((u, idx) => (
                      <tr key={u.userId} className={deactivateId === u.userId ? 'row-danger' : ''}>
                        <td className="row-num">{idx + 1}</td>
                        <td className="user-name-cell">
                          <div className="user-avatar">{(u.userFullName || '?')[0]}</div>
                          {u.userFullName || '—'}
                        </td>
                        <td>{u.phoneNumber || '—'}</td>
                        <td>
                          {u.userCity ? (
                              <>
                                {u.userCity}{u.userState ? `, ${u.userState}` : ''}
                                <br />
                                {u.userPincode && <span style={{ fontSize: '0.8em', color: '#888' }}>{u.userPincode}</span>}
                              </>
                          ) : (
                              '—'
                          )}
                        </td>
                        <td>{u.userDob || '—'}</td>
                        <td>
                          {u.verificationStatus === 'VERIFIED'
                              ? <span className="badge badge-green"><ShieldCheck size={12} /> Verified</span>
                              : <span className="badge badge-gray"><ShieldX size={12} /> Unverified</span>
                          }
                        </td>
                        <td>
                      <span className={`badge ${STATUS_BADGE[u.accountStatus] || STATUS_BADGE['ACTIVE']}`}>
                        {u.accountStatus || 'ACTIVE'}
                      </span>
                        </td>
                        <td>
                          {deactivateId === u.userId ? (
                              <div className="confirm-row">
                                <AlertTriangle size={14} className="warn-icon" />
                                <span className="confirm-text">Deactivate?</span>
                                <button
                                    className="btn-icon-danger"
                                    disabled={actionLoading}
                                    onClick={() => handleDeactivate(u.userId)}
                                >
                                  {actionLoading ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                                </button>
                                <button className="btn-icon-cancel" onClick={() => setDeactivateId(null)}>
                                  <X size={13} />
                                </button>
                              </div>
                          ) : (
                              <div className="action-row">
                                {(u.accountStatus || 'ACTIVE') !== 'DELETED' && (
                                    <button
                                        className="btn-icon-del"
                                        onClick={() => setDeactivateId(u.userId)}
                                        title="Deactivate User"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                )}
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
      </div>
  );
}