import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AdminAuthProvider } from './context/AdminAuthContext';
import AdminProtectedRoute from './components/AdminProtectedRoute';
import AdminLayout from './components/AdminLayout';

import AdminLoginPage    from './pages/AdminLoginPage';
import DashboardPage     from './pages/DashboardPage';
import CategoriesPage    from './pages/CategoriesPage';
import UsersPage         from './pages/UsersPage';
import ItemsPage         from './pages/ItemsPage';
import TransactionsPage  from './pages/TransactionsPage';
import ReviewsPage       from './pages/ReviewsPage';

export default function App() {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <Routes>
          {/* Always show login first — redirect / to /login */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<AdminLoginPage />} />

          {/* Protected admin panel */}
          <Route
            element={
              <AdminProtectedRoute>
                <AdminLayout />
              </AdminProtectedRoute>
            }
          >
            <Route path="/dashboard"    element={<DashboardPage />} />
            <Route path="/categories"   element={<CategoriesPage />} />
            <Route path="/users"        element={<UsersPage />} />
            <Route path="/items"        element={<ItemsPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/reviews"      element={<ReviewsPage />} />
          </Route>

          {/* Catch-all → login */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>

        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3500,
            style: {
              background: '#1e293b',
              color: '#f1f5f9',
              border: '1px solid #334155',
              borderRadius: '10px',
              fontSize: '13px',
              fontFamily: 'Inter, sans-serif',
            },
            success: { iconTheme: { primary: '#10b981', secondary: '#fff' } },
            error:   { iconTheme: { primary: '#ef4444', secondary: '#fff' } },
          }}
        />
      </AdminAuthProvider>
    </BrowserRouter>
  );
}
