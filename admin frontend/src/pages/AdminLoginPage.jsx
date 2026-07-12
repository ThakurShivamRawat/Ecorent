import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { adminLogin } from '../adminAuthService';
import { useAdminAuth } from '../context/AdminAuthContext';

export default function AdminLoginPage() {
  const { loginSuccess } = useAdminAuth();
  const navigate = useNavigate();

  const [form, setForm]     = useState({ username: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState('');
  const [showPw, setShowPw] = useState(false);

  const handleChange = (e) =>
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.username || !form.password) {
      setError('Admin ID and password are required.');
      return;
    }
    setLoading(true);
    try {
      const data = await adminLogin(form);
      loginSuccess(data.token);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = err.response?.data?.message || 'Invalid credentials. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login-bg">
      {/* Animated background glows */}
      <div className="glow glow-1" />
      <div className="glow glow-2" />

      <div className="login-card">
        {/* Logo */}
        <div className="login-logo">
          <div className="logo-icon">
            <ShieldCheck size={28} strokeWidth={2} />
          </div>
          <div>
            <h1 className="login-title">EcoRent Admin</h1>
            <p className="login-subtitle">Secure Administration Portal</p>
          </div>
        </div>

        <div className="login-divider" />

        <form onSubmit={handleSubmit} className="login-form">
          {error && (
            <div className="login-error">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="field-group">
            <label className="field-label">Admin ID</label>
            <input
              type="text"
              name="username"
              id="admin-username"
              value={form.username}
              onChange={handleChange}
              placeholder="Enter admin ID (UUID or phone)"
              className="field-input"
              autoComplete="off"
            />
          </div>

          <div className="field-group">
            <label className="field-label">Password</label>
            <div className="pw-wrapper">
              <input
                type={showPw ? 'text' : 'password'}
                name="password"
                id="admin-password"
                value={form.password}
                onChange={handleChange}
                placeholder="Enter admin password"
                className="field-input"
                autoComplete="current-password"
              />
              <button
                type="button"
                className="pw-toggle"
                onClick={() => setShowPw(v => !v)}
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            id="admin-login-btn"
            type="submit"
            disabled={loading}
            className="login-btn"
          >
            {loading ? (
              <span className="spinner" />
            ) : (
              <ShieldCheck size={16} />
            )}
            {loading ? 'Authenticating…' : 'Sign In to Admin Panel'}
          </button>
        </form>

        <p className="login-hint">
          This portal is restricted to authorized administrators only.
        </p>
      </div>
    </div>
  );
}
