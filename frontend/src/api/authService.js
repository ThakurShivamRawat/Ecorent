// ─── authService.js — Real API ────────────────────────────────────────────────
import api from './axiosConfig';

export const register = (data) => api.post('/register', data);

export const login = async (data) => {
  // Backend expects { phoneNumber, userPassword }
  // Returns { status, message, token }
  const res = await api.post('/login', data);
  return res.data.token;
};

export const getProfile = () => api.get('/profile');

export const updateProfile = (data) => api.put('/profile/update', data);

export const verifyAadhaar = (userAadhaar) =>
  api.post('/profile/verify-aadhaar', { userAadhaar });

export const deleteAccount = () => api.delete('/profile/deactivate');
