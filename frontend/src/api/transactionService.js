// ─── transactionService.js — Real API ─────────────────────────────────────────
import api from './axiosConfig';

// Borrower: request rental
export const rentItem = (data) =>
  api.post('/api/transactions/rent', {
    itemId: data.itemId,
    rentTime: data.rentTime,
    returnTime: data.returnTime,
    quantity: Number(data.quantity),
  });

// Borrower: get their rental history
export const getBorrowerHistory = () =>
  api.get('/api/transactions/history');

// Owner: get incoming requests
export const getOwnerRequests = () =>
  api.get('/api/transactions/owner-requests');

// Borrower actions
export const payTransaction = (id) =>
  api.patch(`/api/transactions/${id}/pay`);

export const activateTransaction = (id) =>
  api.patch(`/api/transactions/${id}/activate`);

export const cancelBorrowerTransaction = (id) =>
  api.patch(`/api/transactions/${id}/cancel-borrower`);

// Owner actions
export const approveTransaction = (id) =>
  api.patch(`/api/transactions/${id}/approve`);

export const rejectTransaction = (id) =>
  api.patch(`/api/transactions/${id}/reject`);

export const cancelTransaction = (id) =>
  api.patch(`/api/transactions/${id}/cancel`);

export const returnTransaction = (id) =>
  api.patch(`/api/transactions/${id}/return`);

export const restockTransaction = (id, isDamaged = false) =>
  api.patch(`/api/transactions/${id}/finalize?isDamaged=${isDamaged}`);
