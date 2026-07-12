import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { getProfile } from '../api/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('ecorent_token'));
  const [user, setUser] = useState(() => {
    const stored = localStorage.getItem('ecorent_user');
    if (stored) {
      try { return JSON.parse(stored); } catch { return null; }
    }
    return null;
  });
  const [loading, setLoading] = useState(false);

  const logout = useCallback(() => {
    localStorage.removeItem('ecorent_token');
    localStorage.removeItem('ecorent_user');
    setToken(null);
    setUser(null);
  }, []);

  const loginSuccess = useCallback(async (newToken) => {
    localStorage.setItem('ecorent_token', newToken);
    setToken(newToken);
    setLoading(true);
    try {
      const res = await getProfile();
      setUser(res.data);
      localStorage.setItem('ecorent_user', JSON.stringify(res.data));
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  // Listen for force-logout events from Axios interceptor (401 responses)
  useEffect(() => {
    const handleForceLogout = () => logout();
    window.addEventListener('force-logout', handleForceLogout);
    return () => window.removeEventListener('force-logout', handleForceLogout);
  }, [logout]);

  return (
    <AuthContext.Provider value={{ token, user, loading, loginSuccess, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
