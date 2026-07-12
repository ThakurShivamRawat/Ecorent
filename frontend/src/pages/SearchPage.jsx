import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { searchItems, getCategories } from '../api/itemService';
import toast from 'react-hot-toast';

function ItemCard({ item }) {
  return (
      <Link
          to={`/item/${item.itemId}`}
          className="group bg-gray-800 border border-gray-700 rounded-xl overflow-hidden hover:border-cyan-500 hover:shadow-lg hover:shadow-cyan-500/10 hover:-translate-y-1 transition-all duration-200"
      >
        <div className="aspect-video bg-gray-900 overflow-hidden">
          {item.imageURl ? (
              <img
                  src={item.imageURl}
                  alt={item.itemName}
                  className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                  onError={(e) => { e.target.style.display = 'none'; }}
              />
          ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-600">
                <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1}
                        d="M4 16l4.586-4.586a2 2 0 0 1 2.828 0L16 16m-2-2l1.586-1.586a2 2 0 0 1 2.828 0L20 14m-6-6h.01M6 20h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2z" />
                </svg>
              </div>
          )}
        </div>
        <div className="p-4">
          <h3 className="font-semibold text-gray-100 line-clamp-1 group-hover:text-cyan-400 transition-colors">
            {item.itemName}
          </h3>
          <div className="flex items-center gap-1.5 mt-1">
            <svg className="w-3.5 h-3.5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <p className="text-sm text-gray-400">
              {item.userCity}{item.userState ? `, ${item.userState}` : ''}
            </p>
          </div>
          <div className="flex items-center justify-between mt-3">
          <span className="text-cyan-500 font-semibold text-sm">
            ₹{item.pricePerDay}<span className="text-gray-500 font-normal">/day</span>
          </span>
          </div>
        </div>
      </Link>
  );
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('query') || '';
  const categoryId = searchParams.get('categoryId') || '';
  const pincode = searchParams.get('pincode') || ''; // <-- CHANGED from city

  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [inputVal, setInputVal] = useState(query);

  const [inputPincode, setInputPincode] = useState(pincode);
  const [fetchingLoc, setFetchingLoc] = useState(false);
  const [activeCityName, setActiveCityName] = useState('');

  useEffect(() => {
    getCategories().then((r) => setCategories(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    setInputVal(query);
    setInputPincode(pincode);

    const params = {};
    if (query) params.query = query;
    if (categoryId) params.categoryId = categoryId;
    if (pincode) params.pincode = pincode; // <-- CHANGED

    searchItems(params)
        .then((r) => setItems(r.data || []))
        .catch(() => setItems([]))
        .finally(() => setLoading(false));
  }, [query, categoryId, pincode]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const p = {};
    if (inputVal.trim()) p.query = inputVal.trim();
    if (categoryId) p.categoryId = categoryId;
    if (inputPincode.trim() && inputPincode.length === 6) p.pincode = inputPincode.trim();
    setSearchParams(p);
  };

  const handlePincodeSearch = async (val) => {
    if (val.length === 6) {
      setFetchingLoc(true);
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${val}`);
        const data = await res.json();
        if (data[0].Status === "Success") {
          setActiveCityName(data[0].PostOffice[0].District);

          const p = {};
          if (query) p.query = query;
          if (categoryId) p.categoryId = categoryId;
          p.pincode = val;
          setSearchParams(p);
          toast.success(`Filtering near ${data[0].PostOffice[0].District}`);
        } else {
          toast.error("Invalid PIN Code");
        }
      } catch (err) {
        toast.error("Location search failed");
      } finally {
        setFetchingLoc(false);
      }
    }
  };

  const clearLocationFilter = () => {
    setInputPincode('');
    setActiveCityName('');
    const p = {};
    if (query) p.query = query;
    if (categoryId) p.categoryId = categoryId;
    setSearchParams(p);
  };

  return (
      <div className="page-wrapper max-w-7xl mx-auto px-4">
        <div className="pt-8 pb-8">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-4 mb-8 bg-gray-800/40 p-4 rounded-xl border border-gray-700/50">
            <select
                value={categoryId}
                onChange={(e) => {
                  const p = {};
                  if (query) p.query = query;
                  if (pincode) p.pincode = pincode;
                  if (e.target.value) p.categoryId = e.target.value;
                  setSearchParams(p);
                }}
                className="px-3 py-2.5 border border-gray-700 rounded-lg text-sm text-gray-300 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>{c.categoryName}</option>
              ))}
            </select>

            <div className="relative">
              <input
                  type="text"
                  placeholder="Enter PIN to filter..."
                  value={inputPincode}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setInputPincode(val);
                    if (val.length === 6) handlePincodeSearch(val);
                  }}
                  className="px-4 py-2.5 border border-gray-700 rounded-lg text-sm text-gray-300 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 min-w-[200px]"
                  maxLength={6}
              />
              {fetchingLoc && (
                  <span className="absolute right-3 top-3 w-4 h-4 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
              )}
            </div>

            <button type="submit" className="px-6 py-2.5 bg-cyan-600 text-white text-sm font-semibold rounded-lg hover:bg-cyan-500 transition-colors">
              Apply Filters
            </button>

            {pincode && activeCityName && (
                <button
                    type="button"
                    onClick={clearLocationFilter}
                    className="px-3 py-2.5 bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 rounded-lg text-sm font-medium hover:bg-cyan-500/20"
                >
                  Viewing: {activeCityName} ✕
                </button>
            )}
          </form>

          {loading ? (
              <div className="flex justify-center py-16">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-cyan-500 border-t-transparent" />
              </div>
          ) : items.length === 0 ? (
              <div className="text-center py-16 text-gray-500">
                <p className="text-lg font-medium text-gray-400">No items found</p>
                <p className="text-sm mt-1">Try a different search term, category, or PIN code</p>
              </div>
          ) : (
              <>
                <p className="text-sm text-gray-400 mb-4">{items.length} result{items.length !== 1 ? 's' : ''} found</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {items.map((item) => <ItemCard key={item.itemId} item={item} />)}
                </div>
              </>
          )}
        </div>
      </div>
  );
}