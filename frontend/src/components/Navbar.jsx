import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/WishlistContext';
import toast from 'react-hot-toast';

// Icons (inline SVG to avoid extra deps)
const SearchIcon = () => (
  <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
  </svg>
);

const HeartIcon = ({ count }) => (
  <span className="relative inline-flex items-center">
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M4.318 6.318a4.5 4.5 0 0 1 6.364 0L12 7.636l1.318-1.318a4.5 4.5 0 1 1 6.364 6.364L12 20.364l-7.682-7.682a4.5 4.5 0 0 1 0-6.364z" />
    </svg>
    {count > 0 && (
      <span className="absolute -top-1.5 -right-1.5 bg-cyan-500 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1">
        {count}
      </span>
    )}
  </span>
);

const ChevronDownIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
  </svg>
);

export default function Navbar() {
  const { token, user, logout } = useAuth();
  const { wishlistCount } = useWishlist();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?query=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleLogout = () => {
    logout();
    setDropdownOpen(false);
    toast.success('Logged out successfully');
    navigate('/');
  };

  const navLink = 'text-sm font-medium text-gray-300 hover:text-cyan-400 hover:scale-[1.02] active:scale-95 transition-all duration-150 whitespace-nowrap';

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-gray-900/80 backdrop-blur-md border-b border-gray-800 h-16 transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 h-full flex items-center gap-4">

        {/* ── LEFT: Logo ─────────────────────────────────────────────────── */}
        <Link to="/" className="flex items-center gap-2 flex-shrink-0" aria-label="EcoRent home">
          <span className="text-2xl md:text-3xl font-extrabold text-[#00e5ff] tracking-wider drop-shadow-[0_0_8px_rgba(0,229,255,0.6)] cursor-pointer select-none">
            EcoRent
          </span>
        </Link>

        {/* ── CENTER: Search Bar ──────────────────────────────────────────── */}
        <form onSubmit={handleSearch} className="flex-1 max-w-xl mx-auto">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2">
              <SearchIcon />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for items to rent…"
              className="hover-glow-element w-full pl-9 pr-4 py-2 text-sm bg-gray-800/50 border border-gray-700 rounded-lg
                         placeholder-gray-500 text-gray-100
                         focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500
                         transition-all duration-150"
            />
          </div>
        </form>

        {/* ── RIGHT: Nav Actions ──────────────────────────────────────────── */}
        <div className="flex items-center gap-3 flex-shrink-0">
          {!token ? (
            // Guest
            <>
              <Link to="/login" className="px-4 py-2 text-sm font-medium text-gray-300 border border-gray-700 rounded-lg hover:text-cyan-400 active:scale-95 transition-all duration-150 hover-glow-element">
                Login
              </Link>
              <Link to="/register" className="px-4 py-2 text-sm font-medium text-gray-900 bg-[#00e5ff] rounded-lg active:scale-95 transition-all duration-150 border border-[#00e5ff] hover-glow-element">
                Register
              </Link>
            </>
          ) : (
            // Authenticated
            <>
              <Link to="/my-items" className={navLink}>My Items</Link>
              <Link to="/my-requests" className={navLink}>My Lendings</Link>
              <Link to="/history" className={navLink}>My Rentals</Link>
              <Link to="/wishlist" className={navLink} aria-label="Wishlist">
                <HeartIcon count={wishlistCount} />
              </Link>

              {/* Profile Dropdown */}
              <div className="relative" ref={dropdownRef}>
                <button
                  onClick={() => setDropdownOpen((o) => !o)}
                  className="flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg border border-gray-700 hover:border-cyan-500 hover:scale-[1.02] active:scale-95 transition-all duration-150"
                  aria-expanded={dropdownOpen}
                >
                  <div className="w-6 h-6 rounded-full bg-cyan-600 flex items-center justify-center flex-shrink-0">
                    <span className="text-white text-xs font-semibold">
                      {user?.userFullName?.[0]?.toUpperCase() || 'U'}
                    </span>
                  </div>
                  <span className="text-sm font-medium text-gray-300 max-w-[90px] truncate">
                    {user?.userFullName?.split(' ')[0] || 'Account'}
                  </span>
                  <ChevronDownIcon />
                </button>

                {dropdownOpen && (
                  <div className="absolute right-0 mt-2 w-52 bg-gray-900 border border-gray-800 rounded-xl shadow-2xl py-1 z-50 animate-fade-in">
                    <div className="px-4 py-2.5 border-b border-gray-800">
                      <p className="text-xs text-gray-500 font-medium">Signed in as</p>
                      <p className="text-sm font-semibold text-gray-100 truncate">{user?.userFullName}</p>
                    </div>
                    <Link
                      to="/profile"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-gray-300 hover:bg-gray-800 hover:text-cyan-400 transition-colors"
                    >
                      My Profile
                    </Link>
                    <hr className="border-gray-800 my-1" />
                    <button
                      onClick={handleLogout}
                      className="w-full text-left flex items-center gap-2 px-4 py-2 text-sm text-red-400 hover:bg-red-500/10 transition-colors"
                    >
                      Log Out
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
