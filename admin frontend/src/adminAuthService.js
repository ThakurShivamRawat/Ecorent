// ─── EcoRent Admin Panel · Auth Service (Production) ─────────────────────────
// Calls POST /admin/login on the real Spring Boot backend.

import api, { ADMIN_SESSION_KEY } from './adminApi';

export async function adminLogin({ username, password }) {
  // Backend expects: { adminId: string, password: string }
  const response = await api.post('/admin/login', {
    adminId: username,
    password: password,
  });
  return response.data; // { status, message, token }
}

export function adminLogout() {
  localStorage.removeItem(ADMIN_SESSION_KEY);
}

export function adminIsLoggedIn() {
  return !!localStorage.getItem(ADMIN_SESSION_KEY);
}

export function adminSaveSession(token) {
  localStorage.setItem(ADMIN_SESSION_KEY, token);
}

export function adminClearSession() {
  localStorage.removeItem(ADMIN_SESSION_KEY);
}
