import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Tag, Users, Package, ArrowRightLeft,
  LogOut, ShieldCheck, ChevronRight, MessageSquare
} from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import toast from 'react-hot-toast';

const NAV_ITEMS = [
  { to: '/dashboard',    label: 'Dashboard',    icon: <LayoutDashboard size={18} /> },
  { to: '/categories',   label: 'Categories',   icon: <Tag size={18} /> },
  { to: '/users',        label: 'Users',        icon: <Users size={18} /> },
  { to: '/items',        label: 'Items',        icon: <Package size={18} /> },
  { to: '/transactions', label: 'Transactions', icon: <ArrowRightLeft size={18} /> },
  { to: '/reviews',      label: 'Reviews',      icon: <MessageSquare size={18} /> },
];

export default function Sidebar() {
  const { logout } = useAdminAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    toast.success('Logged out successfully.');
    navigate('/login', { replace: true });
  }

  return (
    <aside className="sidebar">
      {/* Brand */}
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <ShieldCheck size={22} />
        </div>
        <div className="sidebar-brand-text">
          <span className="sidebar-brand-name">EcoRent</span>
          <span className="sidebar-brand-sub">Admin Panel</span>
        </div>
      </div>

      <div className="sidebar-divider" />

      {/* Nav */}
      <nav className="sidebar-nav">
        <p className="sidebar-section-label">Navigation</p>
        {NAV_ITEMS.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            id={`nav-${item.to.replace('/', '')}`}
            className={({ isActive }) =>
              `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`
            }
          >
            <span className="sidebar-link-icon">{item.icon}</span>
            <span className="sidebar-link-label">{item.label}</span>
            <ChevronRight size={14} className="sidebar-link-arrow" />
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-spacer" />

      {/* Admin badge + logout */}
      <div className="sidebar-footer">
        <div className="sidebar-admin-badge">
          <div className="admin-avatar">A</div>
          <div className="admin-info">
            <p className="admin-name">Administrator</p>
            <p className="admin-role">Super Admin</p>
          </div>
        </div>
        <button
          id="logout-btn"
          className="sidebar-logout"
          onClick={handleLogout}
          title="Logout"
        >
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  );
}
