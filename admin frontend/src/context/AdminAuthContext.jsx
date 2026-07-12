import { createContext, useContext, useState, useCallback } from 'react';
import { adminSaveSession, adminClearSession, adminIsLoggedIn } from '../adminAuthService';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  // Persist login across refreshes by checking localStorage for a real JWT
  const [isAuthenticated, setIsAuthenticated] = useState(() => adminIsLoggedIn());

  const loginSuccess = useCallback((token) => {
    adminSaveSession(token);
    setIsAuthenticated(true);
  }, []);

  const logout = useCallback(() => {
    adminClearSession();
    setIsAuthenticated(false);
  }, []);

  return (
    <AdminAuthContext.Provider value={{ isAuthenticated, loginSuccess, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside <AdminAuthProvider>');
  return ctx;
}
