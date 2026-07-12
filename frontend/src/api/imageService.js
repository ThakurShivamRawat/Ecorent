// ─── imageService.js — Cloudinary Upload ──────────────────────────────────────
import api from './axiosConfig';

/**
 * 1. Get a signed upload token from our backend
 * 2. Upload the image directly to Cloudinary from the browser
 * 3. Return the secure Cloudinary URL
 */
export async function uploadImage(file, folder = 'ecorent_items') {
  // Step 1: Get signature from our backend
  const { data: sig } = await api.get('/api/images/signature', { params: { folder } });

  // Step 2: Upload to Cloudinary using the signed params
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', sig.api_key);
  formData.append('timestamp', sig.timestamp);
  formData.append('signature', sig.signature);
  formData.append('folder', sig.folder);

  const cloudinaryUrl = `https://api.cloudinary.com/v1_1/${sig.cloud_name}/image/upload`;

  const res = await fetch(cloudinaryUrl, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    throw new Error('Image upload failed');
  }

  const result = await res.json();
  return result.secure_url; // The public HTTPS URL of the uploaded image
}
