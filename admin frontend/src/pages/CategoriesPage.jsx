import { useState, useEffect, useRef } from 'react';
import {
  Tag, Plus, Pencil, Trash2, Check, X, Loader2, Search,
  AlertTriangle, ImagePlus, ImageOff,
} from 'lucide-react';
import {
  getAllCategories, addCategory, updateCategory, deleteCategory,
} from '../adminCategoryService';
import toast from 'react-hot-toast';

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Add form
  const [adding, setAdding] = useState(false);
  const [addName, setAddName] = useState('');
  const [addFile, setAddFile] = useState(null);
  const [addPreview, setAddPreview] = useState(null);
  const [addLoading, setAddLoading] = useState(false);

  // Edit state
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editFile, setEditFile] = useState(undefined);
  const [editPreview, setEditPreview] = useState(undefined);
  const [editLoading, setEditLoading] = useState(false);

  // Delete confirm
  const [deleteId, setDeleteId] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const addInputRef = useRef(null);
  const editInputRef = useRef(null);

  useEffect(() => { loadCategories(); }, []);
  useEffect(() => { if (adding) addInputRef.current?.focus(); }, [adding]);
  useEffect(() => { if (editId) editInputRef.current?.focus(); }, [editId]);

  async function loadCategories() {
    setLoading(true);
    try {
      const res = await getAllCategories();
      setCategories(res.data);
    } catch { toast.error('Failed to load categories.'); }
    finally { setLoading(false); }
  }

  function handleAddFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Invalid image file.'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('Image must be under 5 MB.'); return; }
    setAddFile(file);
    setAddPreview(URL.createObjectURL(file));
    e.target.value = '';
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!addName.trim()) { toast.error('Category name cannot be empty.'); return; }
    setAddLoading(true);
    try {
      const res = await addCategory(addName, addFile);
      setCategories(prev => [...prev, res.data]);
      setAddName(''); setAddFile(null); setAddPreview(null); setAdding(false);
      toast.success(`Category "${res.data.categoryName}" created!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add category.');
    } finally { setAddLoading(false); }
  }

  function startEdit(cat) {
    setEditId(cat.categoryId);
    setEditName(cat.categoryName);
    setEditFile(undefined);
    setEditPreview(undefined);
    setDeleteId(null);
  }

  function handleEditFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Invalid image.'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('Max 5 MB.'); return; }
    setEditFile(file);
    setEditPreview(URL.createObjectURL(file));
    e.target.value = '';
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!editName.trim()) { toast.error('Name cannot be empty.'); return; }
    setEditLoading(true);
    try {
      const cat = categories.find(c => c.categoryId === editId);
      const res = await updateCategory(editId, editName, editFile, cat?.categoryImageUrl || '');
      setCategories(prev => prev.map(c => c.categoryId === editId ? res.data : c));
      setEditId(null);
      toast.success('Category updated.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update category.');
    } finally { setEditLoading(false); }
  }

  async function handleDelete(catId) {
    setDeleteLoading(true);
    try {
      await deleteCategory(catId);
      setCategories(prev => prev.filter(c => c.categoryId !== catId));
      setDeleteId(null);
      toast.success('Category deleted.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete category.');
    } finally { setDeleteLoading(false); }
  }

  const filtered = categories.filter(c =>
    c.categoryName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Categories</h1>
          <p className="page-subtitle">Manage rental item categories</p>
        </div>
        <button id="add-category-btn" className="btn-primary"
          onClick={() => { setAdding(true); setEditId(null); setDeleteId(null); }}>
          <Plus size={16} /> Add Category
        </button>
      </div>

      <div className="search-bar-wrapper">
        <Search size={16} className="search-icon" />
        <input id="category-search" type="text" placeholder="Search categories…"
          value={search} onChange={e => setSearch(e.target.value)} className="search-input" />
      </div>

      {/* Add Form */}
      {adding && (
        <form onSubmit={handleAdd} className="add-cat-form">
          <div className="add-cat-form-inner">
            <div className="add-cat-img-col">
              <p className="add-cat-img-label">Category Image</p>
              <div className="add-cat-img-box">
                {addPreview ? (
                  <div className="add-cat-img-preview-wrap">
                    <img src={addPreview} alt="Preview" className="add-cat-img-preview" />
                    <button type="button" className="add-cat-img-remove"
                      onClick={() => { setAddFile(null); setAddPreview(null); }}>
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <label className="add-cat-img-placeholder" htmlFor="add-cat-file">
                    <ImagePlus size={22} /><span>Click to upload</span>
                    <span className="add-cat-img-hint">PNG, JPG, WEBP · max 5 MB</span>
                  </label>
                )}
                <input id="add-cat-file" type="file" accept="image/*"
                  style={{ display: 'none' }} onChange={handleAddFile} />
                {addPreview && (
                  <label htmlFor="add-cat-file" className="add-cat-img-change">
                    <ImagePlus size={12} /> Change
                  </label>
                )}
              </div>
            </div>
            <div className="add-cat-right">
              <div className="field-group" style={{ flex: 1 }}>
                <label className="field-label-sm">Category Name *</label>
                <input ref={addInputRef} id="new-category-name" type="text"
                  value={addName} onChange={e => setAddName(e.target.value)}
                  placeholder="e.g. Musical Instruments" className="field-input-sm" maxLength={60} />
              </div>
              <div className="add-cat-actions">
                <button type="submit" disabled={addLoading} className="btn-confirm">
                  {addLoading ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
                  {addLoading ? 'Uploading…' : 'Save Category'}
                </button>
                <button type="button" className="btn-cancel"
                  onClick={() => { setAdding(false); setAddName(''); setAddFile(null); setAddPreview(null); }}>
                  <X size={15} /> Cancel
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Table */}
      <div className="section-card">
        {loading ? (
          <div className="table-loading"><Loader2 size={28} className="spin" /><p>Loading categories…</p></div>
        ) : filtered.length === 0 ? (
          <div className="table-empty">
            <Tag size={32} />
            <p>{search ? 'No categories match.' : 'No categories yet.'}</p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="admin-table">
              <thead><tr><th>#</th><th>Image</th><th>Category Name</th><th style={{textAlign:'right'}}>Actions</th></tr></thead>
              <tbody>
                {filtered.map((cat, idx) => (
                  <tr key={cat.categoryId} className={deleteId === cat.categoryId ? 'row-danger' : ''}>
                    <td className="row-num">{idx + 1}</td>
                    <td>
                      {editId === cat.categoryId ? (
                        <div className="edit-img-cell">
                          {(editPreview !== undefined ? editPreview : cat.categoryImageUrl) ? (
                            <div className="edit-img-wrap">
                              <img src={editPreview !== undefined ? editPreview : cat.categoryImageUrl} alt={cat.categoryName} className="cat-thumb" />
                              <label className="edit-img-overlay" htmlFor={`edit-img-${cat.categoryId}`}><ImagePlus size={12} /></label>
                              <button type="button" className="edit-img-remove"
                                onClick={() => { setEditFile(null); setEditPreview(null); }}>
                                <X size={10} />
                              </button>
                            </div>
                          ) : (
                            <label className="cat-thumb-placeholder" htmlFor={`edit-img-${cat.categoryId}`}>
                              <ImagePlus size={14} />
                            </label>
                          )}
                          <input id={`edit-img-${cat.categoryId}`} type="file" accept="image/*"
                            style={{ display: 'none' }} onChange={handleEditFile} />
                        </div>
                      ) : (
                        cat.categoryImageUrl ? (
                          <img src={cat.categoryImageUrl} alt={cat.categoryName} className="cat-thumb" />
                        ) : (
                          <div className="cat-thumb-empty"><ImageOff size={14} /></div>
                        )
                      )}
                    </td>
                    <td>
                      {editId === cat.categoryId ? (
                        <form onSubmit={handleUpdate} className="edit-inline-form">
                          <input ref={editInputRef} type="text" value={editName}
                            onChange={e => setEditName(e.target.value)} className="edit-inline-input" maxLength={60} />
                          <button type="submit" disabled={editLoading} className="btn-icon-confirm">
                            {editLoading ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                          </button>
                          <button type="button" className="btn-icon-cancel" onClick={() => setEditId(null)}><X size={14} /></button>
                        </form>
                      ) : (
                        <span className="cat-name-cell"><span className="cat-dot" />{cat.categoryName}</span>
                      )}
                    </td>
                    <td>
                      {deleteId === cat.categoryId ? (
                        <div className="confirm-row">
                          <AlertTriangle size={14} className="warn-icon" />
                          <span className="confirm-text">Delete?</span>
                          <button className="btn-icon-danger" disabled={deleteLoading}
                            onClick={() => handleDelete(cat.categoryId)}>
                            {deleteLoading ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                          </button>
                          <button className="btn-icon-cancel" onClick={() => setDeleteId(null)}><X size={13} /></button>
                        </div>
                      ) : (
                        <div className="action-row">
                          <button className="btn-icon-edit" onClick={() => startEdit(cat)}><Pencil size={14} /></button>
                          <button className="btn-icon-del" onClick={() => { setDeleteId(cat.categoryId); setEditId(null); }}><Trash2 size={14} /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="helper-text">
        <Tag size={12} /> {categories.length} total categor{categories.length === 1 ? 'y' : 'ies'}
      </p>
    </div>
  );
}
