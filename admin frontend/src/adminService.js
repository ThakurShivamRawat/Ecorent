// ─── EcoRent Admin Panel · Admin Service (Production) ────────────────────────
// Calls /admin/* endpoints for dashboard stats, users, items, transactions.

import api from './adminApi';

// ── Dashboard ────────────────────────────────────────────────────────────────
export async function getAdminStats() {
  const res = await api.get('/admin/stats');
  return res.data; // DashboardStatsDTO { totalUsers, totalItems, totalTransactions }
}

// ── Users ────────────────────────────────────────────────────────────────────
export async function getAllUsers() {
  const res = await api.get('/admin/users');
  return res.data; // ProfileInfoDTO[]
}

export async function deactivateUser(userId) {
  return api.delete(`/admin/users/${userId}`);
}

// ── Items ────────────────────────────────────────────────────────────────────
export async function getAllItems() {
  const res = await api.get('/admin/items');
  return res.data; // ItemDisplayResponseDTO[]
}

export async function deleteItem(itemId) {
  return api.delete(`/admin/items/${itemId}`);
}

// ── Transactions ─────────────────────────────────────────────────────────────
export async function getAllTransactions() {
  const res = await api.get('/admin/transactions');
  return res.data; // TransactionDTO[]
}
