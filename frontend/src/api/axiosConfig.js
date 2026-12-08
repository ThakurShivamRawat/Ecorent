import axios from 'axios';
import toast from 'react-hot-toast';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

// ─── Request Interceptor: attach JWT token ───────────────────────────────────
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ecorent_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ─── Response Interceptor: global error handling ─────────────────────────────
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const data = error.response?.data;

    // 401 Unauthorized → force logout
    if (status === 401) {
      localStorage.removeItem('ecorent_token');
      localStorage.removeItem('ecorent_user');
      window.dispatchEvent(new Event('force-logout'));
      toast.error(data?.message || 'Session expired. Please log in again.');
      return Promise.reject(error);
    }

    // 403 Forbidden
    if (status === 403) {
      const msg = typeof data === 'string' ? data : data?.message;
      toast.error(msg || 'Access denied.');
      return Promise.reject(error);
    }

    // 409 Conflict (optimistic locking, duplicate data, business logic)
    if (status === 409) {
      toast.error(data?.message || 'A conflict occurred. Please refresh and try again.');
      return Promise.reject(error);
    }

    // 400 Validation errors
    if (status === 400 && data?.fieldErrors) {
      const firstError = Object.values(data.fieldErrors)[0];
      toast.error(firstError || 'Validation failed.');
      return Promise.reject(error);
    }

    // 404 Not Found
    if (status === 404) {
      toast.error(data?.message || 'Resource not found.');
      return Promise.reject(error);
    }

    // Generic fallback
    if (data?.message) {
      toast.error(data.message);
    } else if (status >= 500) {
      toast.error('Server error. Please try again later.');
    }

    return Promise.reject(error);
  }
);

export default api;
