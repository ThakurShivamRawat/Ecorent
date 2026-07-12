import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { getMyItems, deleteItem, addItem, updateItem, getCategories } from '../api/itemService';
import { uploadImage } from '../api/imageService';
import toast from 'react-hot-toast';

const inputCls = 'w-full px-3 py-2 bg-gray-900/50 border border-gray-700 rounded-lg text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 transition-all';

const EMPTY_FORM = {
  itemName: '',
  itemDescription: '',
  imageURl: '',
  pricePerDay: '',
  securityDeposit: '',
  itemQuantity: 1,
  categorySet: [],
};

function ItemForm({ initial, categories, onSave, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // NEW STATES: Hold the file locally until submit
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(initial?.imageURl || '');

  const fileRef = useRef(null);

  const toggleCategory = (id) => {
    setForm((f) => ({
      ...f,
      categorySet: f.categorySet.includes(id)
          ? f.categorySet.filter((c) => c !== id)
          : [...f.categorySet, id],
    }));
  };

  // UPDATED: Only validates and creates a local preview (Zero Cloudinary cost)
  const handleImageSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be under 5MB.');
      return;
    }

    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file)); // Instantly show image locally
  };

  // UPDATED: Uploads image right before saving the item
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.itemName.trim()) { toast.error('Item name is required.'); return; }

    setSaving(true);
    try {
      let finalImageUrl = form.imageURl;

      // If a new file was selected, upload it NOW
      if (imageFile) {
        finalImageUrl = await uploadImage(imageFile);
      }

      await onSave({
        ...form,
        imageURl: finalImageUrl, // Attach the real URL
        pricePerDay: Number(form.pricePerDay),
        securityDeposit: Number(form.securityDeposit || 0),
        itemQuantity: Number(form.itemQuantity)
      });
    } catch (error) {
      toast.error('Failed to save item. If you uploaded a large image, it might have failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-gray-300 mb-1">Item Name *</label>
          <input value={form.itemName} onChange={(e) => setForm(f => ({ ...f, itemName: e.target.value }))}
                 placeholder="e.g. Canon DSLR Camera" className={inputCls} required />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-300 mb-1">Description</label>
          <textarea rows={3} value={form.itemDescription} onChange={(e) => setForm(f => ({ ...f, itemDescription: e.target.value }))}
                    placeholder="Describe the item, condition, includes…" className={`${inputCls} resize-none`} />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-300 mb-1">Item Image</label>
          <div className="flex items-start gap-4">
            <div className="w-24 h-20 rounded-lg bg-gray-900 border border-gray-700 overflow-hidden flex-shrink-0 flex items-center justify-center">
              {previewUrl ? (
                  <img src={previewUrl} alt="Preview" className="w-full h-full object-contain" />
              ) : (
                  <svg className="w-8 h-8 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1}
                          d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
              )}
            </div>
            <div className="flex-1">
              <input ref={fileRef} type="file" accept="image/*" onChange={handleImageSelect} className="hidden" />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={saving}
                      className="px-4 py-2 bg-gray-800 border border-gray-700 text-gray-300 text-xs font-medium rounded-lg hover:border-cyan-500 hover:text-cyan-400 transition-all disabled:opacity-50 flex items-center gap-2">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                {previewUrl ? 'Change Image' : 'Select Image'}
              </button>
              <p className="text-[10px] text-gray-500 mt-1">JPG, PNG, WebP · Max 5MB</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-300 mb-1">Price / Day (₹) *</label>
            <input type="number" min={0} value={form.pricePerDay} onChange={(e) => setForm(f => ({ ...f, pricePerDay: e.target.value }))}
                   className={inputCls} required />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-300 mb-1">Security Dep. (₹) *</label>
            <input type="number" min={0} value={form.securityDeposit} onChange={(e) => setForm(f => ({ ...f, securityDeposit: e.target.value }))}
                   className={inputCls} required />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-300 mb-1">Quantity *</label>
            <input type="number" min={1} value={form.itemQuantity} onChange={(e) => setForm(f => ({ ...f, itemQuantity: e.target.value }))}
                   className={inputCls} required />
          </div>
        </div>
        {categories.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-2">Categories</label>
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => (
                    <button type="button" key={cat.categoryId}
                            onClick={() => toggleCategory(cat.categoryId)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-all ${
                                form.categorySet.includes(cat.categoryId)
                                    ? 'bg-cyan-500 text-white border-cyan-500'
                                    : 'bg-gray-800 text-gray-300 border-gray-700 hover:border-cyan-500 hover:text-white'
                            }`}
                    >
                      {cat.categoryName}
                    </button>
                ))}
              </div>
            </div>
        )}
        <div className="flex gap-3 pt-1">
          <button type="submit" disabled={saving}
                  className="px-5 py-2 bg-cyan-600 text-white text-sm font-medium rounded-lg hover:bg-cyan-500 disabled:opacity-60 disabled:hover:scale-100 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2">
            {saving && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            {saving ? (imageFile ? 'Uploading & Saving…' : 'Saving…') : 'Save Item'}
          </button>
          <button type="button" onClick={onCancel} className="px-4 py-2 border border-gray-700 text-gray-400 text-sm rounded-lg hover:bg-gray-800 transition-colors">
            Cancel
          </button>
        </div>
      </form>
  );
}

export default function MyItemsPage() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState(null); // null | 'add' | {itemId, data}
  const [deleting, setDeleting] = useState(null);

  const loadItems = () => {
    setLoading(true);
    Promise.all([getMyItems(), getCategories()])
        .then(([itemsRes, catRes]) => {
          setItems(itemsRes.data || []);
          setCategories(catRes.data || []);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
  };

  useEffect(() => { loadItems(); }, []);

  const handleAdd = async (data) => {
    try {
      await addItem(data);
      toast.success('Item listed successfully!');
      setMode(null);
      loadItems();
    } catch {
      // interceptor handles
    }
  };

  const handleUpdate = async (itemId, data) => {
    try {
      await updateItem(itemId, data);
      toast.success('Item updated!');
      setMode(null);
      loadItems();
    } catch {
      // interceptor handles
    }
  };

  const handleDelete = async (itemId) => {
    setDeleting(itemId);
    try {
      await deleteItem(itemId);
      toast.success('Item deleted.');
      setItems((prev) => prev.filter((i) => i.itemId !== itemId));
    } catch {
      // interceptor handles
    } finally {
      setDeleting(null);
    }
  };

  return (
      <div className="page-wrapper max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-100">My Items</h1>
            <p className="text-sm text-gray-400 mt-0.5">Manage your rental listings</p>
          </div>
          <button onClick={() => setMode('add')}
                  className="px-4 py-2 bg-cyan-600 text-white text-sm font-medium rounded-lg hover:bg-cyan-500 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Item
          </button>
        </div>

        {mode === 'add' && (
            <div className="bg-gray-800/50 border border-cyan-500/30 rounded-2xl p-6 mb-6 shadow-lg">
              <h2 className="text-base font-semibold text-gray-100 mb-5">List a New Item</h2>
              <ItemForm categories={categories} onSave={handleAdd} onCancel={() => setMode(null)} />
            </div>
        )}

        {loading ? (
            <div className="flex justify-center py-16">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-cyan-500 border-t-transparent" />
            </div>
        ) : items.length === 0 && mode !== 'add' ? (
            <div className="text-center py-16 text-gray-500">
              <p className="text-lg font-medium">No items listed yet</p>
              <p className="text-sm mt-1">Click "Add Item" to create your first listing</p>
            </div>
        ) : (
            <div className="space-y-4">
              {items.map((item) => (
                  <div key={item.itemId}>
                    {mode?.itemId === item.itemId ? (
                        <div className="bg-gray-800/50 border border-cyan-500/30 rounded-2xl p-6 shadow-lg">
                          <h2 className="text-base font-semibold text-gray-100 mb-5">Edit Item</h2>
                          <ItemForm
                              initial={{
                                itemName: item.itemName,
                                itemDescription: item.itemDescription,
                                imageURl: item.imageURl || '',
                                pricePerDay: item.pricePerDay,
                                securityDeposit: item.securityDeposit || 0,
                                itemQuantity: item.itemQuantity,
                                categorySet: item.categorySet?.map((c) => c.categoryId) || [],
                              }}
                              categories={categories}
                              onSave={(data) => handleUpdate(item.itemId, data)}
                              onCancel={() => setMode(null)}
                          />
                        </div>
                    ) : (
                        <div className="bg-gray-800/50 border border-gray-700 rounded-xl p-4 flex gap-4 items-start hover:border-cyan-500/50 transition-colors">
                          {item.imageURl && (
                              <img src={item.imageURl} alt={item.itemName}
                                   className="w-20 h-16 object-contain rounded-lg flex-shrink-0 bg-gray-900"
                                   onError={(e) => { e.target.style.display = 'none'; }}
                              />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <Link to={`/item/${item.itemId}`} className="font-semibold text-gray-100 hover:text-cyan-400 transition-colors line-clamp-1">
                                {item.itemName}
                              </Link>
                              <div className="flex gap-2 flex-shrink-0">
                                <button onClick={() => setMode({ itemId: item.itemId })}
                                        className="px-3 py-1.5 border border-gray-700 text-gray-400 text-xs font-medium rounded-lg hover:border-cyan-500 hover:text-cyan-400 transition-all">
                                  Edit
                                </button>
                                <button onClick={() => handleDelete(item.itemId)} disabled={deleting === item.itemId}
                                        className="px-3 py-1.5 border border-red-500/30 text-red-400 text-xs font-medium rounded-lg hover:bg-red-500/10 transition-all disabled:opacity-50">
                                  {deleting === item.itemId ? '…' : 'Delete'}
                                </button>
                              </div>
                            </div>
                            <p className="text-xs text-gray-400 mt-1 line-clamp-1">{item.itemDescription}</p>
                            <div className="flex items-center gap-4 mt-2">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-cyan-500">₹{item.pricePerDay}/day</span>
                                {item.securityDeposit > 0 && <span className="text-xs font-medium text-amber-500 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded">+ ₹{item.securityDeposit} dep.</span>}
                              </div>
                              <span className="text-xs text-gray-400">{item.itemQuantity} available</span>
                            </div>
                          </div>
                        </div>
                    )}
                  </div>
              ))}
            </div>
        )}
      </div>
  );
}