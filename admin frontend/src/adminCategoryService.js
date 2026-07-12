// ─── EcoRent Admin Panel · Category Service (Production) ─────────────────────
// Calls /admin/categories/* on the real Spring Boot backend.
// Backend uses Cloudinary URLs for images — we upload via the signature endpoint.

import api from './adminApi';

// ── Cloudinary direct upload helper ──────────────────────────────────────────
async function uploadCategoryImage(file) {
  // Step 1: Get a signed upload signature from our backend
  const { data: sigData } = await api.get('/api/images/signature', {
    params: { folder: 'ecorent_categories' },
  });

  // Step 2: Upload directly to Cloudinary
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', sigData.api_key);
  formData.append('timestamp', sigData.timestamp);
  formData.append('signature', sigData.signature);
  formData.append('folder', sigData.folder);

  const cloudRes = await fetch(
    `https://api.cloudinary.com/v1_1/${sigData.cloud_name}/image/upload`,
    { method: 'POST', body: formData }
  );

  if (!cloudRes.ok) throw new Error('Cloudinary upload failed');
  const cloudData = await cloudRes.json();
  return cloudData.secure_url;
}

// ── CRUD Operations ──────────────────────────────────────────────────────────

export async function getAllCategories() {
  const res = await api.get('/admin/categories/list');
  return res; // { data: CategoryDTO[] }
}

/**
 * @param {string} categoryName
 * @param {File|null} imageFile - raw File object from input[type=file]
 */
export async function addCategory(categoryName, imageFile = null) {
  let categoryImageUrl = '';
  if (imageFile) {
    categoryImageUrl = await uploadCategoryImage(imageFile);
  }

  const res = await api.post('/admin/categories/add', {
    categoryName: categoryName.trim(),
    categoryImageUrl,
  });
  return res; // { data: CategoryDTO }
}

/**
 * @param {string} categoryId
 * @param {string} categoryName
 * @param {File|null|undefined} imageFile - File for new image, null to clear, undefined to keep
 * @param {string} currentImageUrl - existing image URL to keep if imageFile is undefined
 */
export async function updateCategory(categoryId, categoryName, imageFile = undefined, currentImageUrl = '') {
  let categoryImageUrl = currentImageUrl;

  if (imageFile === null) {
    categoryImageUrl = '';
  } else if (imageFile instanceof File) {
    categoryImageUrl = await uploadCategoryImage(imageFile);
  }

  const res = await api.put(`/admin/categories/update/${categoryId}`, {
    categoryName: categoryName.trim(),
    categoryImageUrl,
  });
  return res; // { data: CategoryDTO }
}

export async function deleteCategory(categoryId) {
  return api.delete(`/admin/categories/delete/${categoryId}`);
}
