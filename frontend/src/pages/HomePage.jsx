import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { searchItems, getCategories } from '../api/itemService';
import styles from './HomePage.module.css';

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Browse & Discover",
    desc: "Explore thousands of items available for rent near you. Use our smart filters to find exactly what you need.",
  },
  {
    step: "02",
    title: "Book Instantly",
    desc: "Pick your dates, confirm your details, and book in seconds. No paperwork, no hassle — just seamless renting.",
  },
  {
    step: "03",
    title: "Meet & Collect",
    desc: "Meet the owner at the agreed location, collect the item, and you're ready to go. It's that simple.",
  },
  {
    step: "04",
    title: "Return & Review",
    desc: "Return the item on time and leave a review. Help build trust in our community of verified renters.",
  },
];

function FeaturedCard({ item }) {
  return (
    <Link to={`/item/${item.itemId}`}
      className="group bg-gray-800 border border-gray-700 rounded-2xl overflow-hidden hover-glow-card">
      <div className="aspect-video bg-gray-900 overflow-hidden">
        {item.imageURl ? (
          <img src={item.imageURl} alt={item.itemName}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300 ease-out"
            onError={(e) => { e.target.style.display = 'none'; }}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-gray-800 to-gray-900 flex items-center justify-center">
            <span className="text-4xl">📦</span>
          </div>
        )}
      </div>
      <div className="p-4">
        <h3 className="font-semibold text-gray-100 line-clamp-1 group-hover:text-cyan-400 transition-colors">
          {item.itemName}
        </h3>
        {item.userCity && <p className="text-sm text-gray-400 mt-1">{item.userCity}</p>}
        <div className="flex items-center justify-between mt-3">
          <span className="text-cyan-600 font-bold">₹{item.pricePerDay}<span className="text-xs text-gray-400 font-normal ml-0.5">/day</span></span>
        </div>
      </div>
    </Link>
  );
}

export default function HomePage() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [itemsRes, catRes] = await Promise.all([
          searchItems({}),
          getCategories(),
        ]);
        setItems(itemsRes.data || []);
        setCategories(catRes.data || []);
      } catch {} finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // When category changes, re-fetch from API with filter
  useEffect(() => {
    if (activeCategory) {
      setLoading(true);
      searchItems({ categoryId: activeCategory })
        .then((res) => setItems(res.data || []))
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      // Fetch all when no category selected
      setLoading(true);
      searchItems({})
        .then((res) => setItems(res.data || []))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [activeCategory]);

  const filtered = items;

  return (
    <div className="page-wrapper">
      {/* Hero */}
      <section className={styles.hero} aria-label="Hero section">
        <div className={styles.heroContent}>
          {/* --- HERO BADGE --- */}
          <div className={styles.heroBadge}>
            <span role="img" aria-label="zap">⚡</span>
            India's #1 P2P Renting Platform
          </div>

          {/* --- HERO HEADLINE --- */}
          <h1 className={styles.heroTitle}>
            Rent <span className={styles.heroTitleAccent}>Anything</span>, Anytime.<br />
            Why Buy When You Can <span className={styles.heroTitleAccent}>Rent</span>?
          </h1>

          {/* --- HERO SUBTITLE --- */}
          <p className={styles.heroSubtitle}>
            Discover thousands of items available to rent near you — from cameras and bikes to camping gear and gaming consoles. Save money, reduce clutter, and live smarter.
          </p>

        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 py-10">
        {/* Category Tabs (Revolving) */}
        {categories.length > 0 && (
          <div className="overflow-hidden w-full mb-8 relative group">
            {/* Fade edges to blend with background */}
            <div className="absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[#0b0f19] to-transparent z-10 pointer-events-none"></div>
            <div className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#0b0f19] to-transparent z-10 pointer-events-none"></div>
            
            <div className="flex gap-4 w-max animate-marquee py-6 pr-4">
              {[...categories, ...categories, ...categories, ...categories].map((c, i) => {
                const gradients = [
                  'from-blue-600/20 to-purple-600/20 hover:from-blue-500/30 hover:to-purple-500/30 border-blue-500/20 hover:border-blue-500/50 text-blue-100',
                  'from-emerald-600/20 to-cyan-600/20 hover:from-emerald-500/30 hover:to-cyan-500/30 border-cyan-500/20 hover:border-cyan-500/50 text-cyan-100',
                  'from-amber-600/20 to-orange-600/20 hover:from-amber-500/30 hover:to-orange-500/30 border-amber-500/20 hover:border-amber-500/50 text-amber-100',
                  'from-pink-600/20 to-rose-600/20 hover:from-pink-500/30 hover:to-rose-500/30 border-pink-500/20 hover:border-pink-500/50 text-pink-100',
                ];
                const activeGradients = [
                  'from-blue-600 to-purple-600 border-blue-400 text-white shadow-lg shadow-blue-500/25',
                  'from-emerald-600 to-cyan-600 border-cyan-400 text-white shadow-lg shadow-cyan-500/25',
                  'from-amber-600 to-orange-600 border-amber-400 text-white shadow-lg shadow-amber-500/25',
                  'from-pink-600 to-rose-600 border-pink-400 text-white shadow-lg shadow-pink-500/25',
                ];
                
                const origIdx = categories.findIndex(cat => cat.categoryId === c.categoryId);
                const colorIdx = origIdx >= 0 ? origIdx % 4 : 0;
                const isActive = activeCategory === c.categoryId;

                return (
                  <button
                    key={`${c.categoryId}-${i}`}
                    onClick={() => setActiveCategory(isActive ? '' : c.categoryId)}
                    className={`hover-glow-card w-44 h-auto min-h-[6rem] rounded-2xl flex flex-col items-center justify-center text-center p-4 font-bold text-base tracking-wide flex-shrink-0 border bg-[rgb(30,30,30)] transition-all duration-300 ${
                      isActive ? activeGradients[colorIdx] : gradients[colorIdx]
                    }`}
                  >
                    {(c.categoryImageUrl || c.imageUrl || c.imageURl) && (
                      <img 
                        src={c.categoryImageUrl || c.imageUrl || c.imageURl} 
                        alt={c.categoryName} 
                        className="w-10 h-10 mb-2 object-contain drop-shadow-md"
                        onError={(e) => { e.target.style.display = 'none'; }}
                      />
                    )}
                    {c.categoryName}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Section header */}
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-100">
            {activeCategory ? categories.find(c => c.categoryId === activeCategory)?.categoryName : 'Available Items'}
          </h2>
          <Link to="/search" className="text-sm text-cyan-600 hover:underline font-medium">
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <div className="animate-spin rounded-full h-8 w-8 border-2 border-cyan-500 border-t-transparent" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <p>No items found in this category</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.slice(0, 20).map((item) => (
              <FeaturedCard key={item.itemId} item={item} />
            ))}
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════
          HOW IT WORKS SECTION
          ══════════════════════════════════════════ */}
      <section className={styles.howItWorks} aria-label="How Rentify works">
        <div className={styles.sectionContainer}>
          {/* --- HOW IT WORKS HEADER --- */}
          <div style={{ textAlign: "center" }}>
            <h2 style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--text-primary)", marginBottom: 8 }}>
              How <span style={{ color: "var(--accent)" }}>Rentify</span> Works
            </h2>
            <p style={{ color: "var(--text-secondary)" }}>
              Rent in 4 easy steps — zero complexity, maximum convenience.
            </p>
          </div>

          {/* --- HOW IT WORKS STEPS GRID --- */}
          <div className={styles.stepsGrid}>
            {HOW_IT_WORKS.map((step) => (
              <div key={step.step} className={styles.stepCard}>
                <div className={styles.stepNumber}>{step.step}</div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
