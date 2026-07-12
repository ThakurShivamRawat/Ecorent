// ─── itemService.js — Real API ────────────────────────────────────────────────
import api from './axiosConfig';

// Public: search items on the marketplace (also used for homepage with no params)
// UPDATED: Simply passes the exact params object (including 'pincode') to the backend
export const searchItems = (params = {}) =>
    api.get('/items/search', { params });

// Public: get single item detail
export const getPublicItemDetails = (itemId) =>
    api.get(`/items/display/${itemId}`);

// Public: get all categories
export const getCategories = () =>
    api.get('/admin/categories/list');

// Authenticated: owner's item list
export const getMyItems = () =>
    api.get('/items/display');

// Authenticated: add new item
export const addItem = (data) =>
    api.post('/items/add', {
        itemName: data.itemName,
        itemDescription: data.itemDescription,
        imageURl: data.imageURl,
        pricePerDay: Number(data.pricePerDay),
        securityDeposit: Number(data.securityDeposit || 0),
        itemQuantity: Number(data.itemQuantity),
        categorySet: data.categorySet, // Set<UUID>
    });

// Authenticated: update item
export const updateItem = (itemId, data) =>
    api.put(`/items/update/${itemId}`, {
        itemName: data.itemName,
        itemDescription: data.itemDescription,
        imageURl: data.imageURl,
        pricePerDay: Number(data.pricePerDay),
        securityDeposit: Number(data.securityDeposit || 0),
        itemQuantity: Number(data.itemQuantity),
        categorySet: data.categorySet,
    });

// Authenticated: delete item
export const deleteItem = (itemId) =>
    api.delete(`/items/delete/${itemId}`);