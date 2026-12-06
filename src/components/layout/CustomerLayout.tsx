import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Menu,
  ShoppingBag,
  X,
  Clock,
  MapPin,
  Phone,
  ShieldCheck,
  Database,
  RefreshCw,
} from 'lucide-react';
import { useStore } from '../../providers/StoreProvider';
import { useCart } from '../../providers/CartProvider';
import { CartDrawer } from '../../features/cart/CartDrawer';
import { OrderCompletionReviewWatcher } from '../orders/OrderCompletionReviewWatcher';
import { formatTime12h, formatPhp } from '../../lib/utils';

const NAV_LINKS = [
  { to: '/', label: 'Home', exact: true },
  { to: '/menu', label: 'Menu' },
  { to: '/group-meals', label: 'Group Meals' },
  { to: '/party-platters', label: 'Party Platters' },
  { to: '/drink-station', label: 'Drink Station' },
  { to: '/reviews', label: 'Reviews' },
  { to: '/track', label: 'Track Order' },
];

export function CustomerLayout() {
  const { data, loading, error, errorCode, refresh } = useStore();
  const { itemCount, subtotal, setDrawerOpen, cartBumpTick } = useCart();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cartBumping, setCartBumping] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (cartBumpTick === 0) return;
    setCartBumping(true);
    const timer = window.setTimeout(() => setCartBumping(false), 380);
    return () => window.clearTimeout(timer);
  }, [cartBumpTick]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Lock body scroll & close on Escape when mobile navigation drawer is open
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const settings = data?.settings;
  const liveStatus = data?.liveStatus;
  const showFloatingCart = itemCount > 0 && location.pathname !== '/checkout';
  const needsSupabaseSetup =
    !loading &&
    !data &&
    (errorCode === 'SUPABASE_NOT_CONFIGURED' ||
      errorCode === '42P01' ||
      errorCode === 'PGRST205');

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#FAF6F0] text-[#30251D] overflow-x-clip">
      {/* Top Bar — Strict 3-zone single-row contract */}
      <header className="sticky top-0 z-40 bg-[#FAF6F0]/95 backdrop-blur-sm border-b border-[#E8DDD0] pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className="font-serif text-lg sm:text-2xl font-bold tracking-tight text-[#3D2817] truncate min-w-0"
          >
            {settings?.cafeName || 'VALCO Cafe'}
          </Link>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-5 xl:gap-7 text-sm font-medium text-[#30251D]/85"
          >
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors duration-150 ${
                    isActive
                      ? 'border-[#3D2817] text-[#3D2817] font-semibold'
                      : 'border-transparent hover:border-[#C98A3E] hover:text-[#3D2817]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Primary Cart Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-cart-target="true"
              onClick={() => setDrawerOpen(true)}
              aria-label={`Open cart with ${itemCount} items`}
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-11 sm:h-10 px-3 sm:px-4 rounded-lg bg-[#3D2817] text-[#FAF6F0] text-sm font-medium hover:bg-[#2B1B0F] transition-all duration-200 whitespace-nowrap shrink-0 touch-manipulation ${
                cartBumping ? 'scale-110 ring-2 ring-[#C98A3E] ring-offset-2 ring-offset-[#FAF6F0]' : 'scale-100'
              }`}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>Cart</span>
              {itemCount > 0 && (
                <span className="font-mono tabular-nums text-xs text-[#E8DDD0]">
                  ({itemCount})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-customer-nav"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#E8DDD0] bg-white text-[#3D2817] hover:bg-[#FAF6F0] touch-manipulation"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Slide-Over Navigation Drawer with Backdrop */}
      {mobileMenuOpen && (
        <div
          id="mobile-customer-nav"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          className="lg:hidden fixed inset-0 z-50 flex justify-end bg-[#30251D]/55 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-72 max-w-[85vw] h-[100dvh] bg-white border-l border-[#E8DDD0] shadow-2xl flex flex-col pt-safe">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#E8DDD0] shrink-0">
              <span className="font-serif text-lg font-bold text-[#3D2817] truncate">
                {settings?.cafeName || 'VALCO Cafe'}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center w-11 h-11 -mr-1.5 rounded-lg text-[#82776D] hover:text-[#3D2817] hover:bg-[#FAF6F0] touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-1">
              {NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.exact}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center min-h-[44px] px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#3D2817] text-[#FAF6F0] font-semibold'
                        : 'text-[#30251D] hover:bg-[#FAF6F0]'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <a
                href="/#about"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center min-h-[44px] px-3.5 py-2.5 rounded-lg text-sm font-medium text-[#30251D] hover:bg-[#FAF6F0]"
              >
                About & Contact
              </a>
            </nav>

            <div className="p-3 border-t border-[#E8DDD0] bg-[#FAF6F0]/60 space-y-1 pb-[max(1rem,env(safe-area-inset-bottom))] shrink-0">
              <Link
                to="/rider"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium text-[#82776D] hover:text-[#3D2817] hover:bg-white"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Rider Delivery Portal</span>
              </Link>
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium text-[#82776D] hover:text-[#3D2817] hover:bg-white"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Staff & Admin Portal</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Closed / Pause informational strip (non-sticky so mobile sticky cap stays <= 15%) */}
      {liveStatus?.closedBanner && (
        <div className="bg-[#3D2817] text-[#FAF6F0] text-center px-4 py-2.5 text-xs sm:text-sm">
          <span>{liveStatus.closedBanner}</span>
          <span className="mx-2 text-[#C98A3E]" aria-hidden="true">
            ·
          </span>
          <span className="text-[#E8DDD0]">{liveStatus.nextOpeningText}</span>
        </div>
      )}

      {/* Supabase Connection Setup Guidance (when secrets or SQL migration are pending) */}
      {needsSupabaseSetup && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <div className="bg-white border border-[#C98A3E]/50 rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] flex items-center justify-center shrink-0">
                <Database className="w-5 h-5 text-[#C98A3E]" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h2 className="font-serif text-lg font-semibold text-[#3D2817]">
                  {errorCode === 'SUPABASE_NOT_CONFIGURED'
                    ? 'Connect Supabase to Load Menu & Live Ordering'
                    : 'Run the Supabase Schema Migration'}
                </h2>
                <p className="text-sm text-[#82776D] leading-relaxed break-words">
                  {errorCode === 'SUPABASE_NOT_CONFIGURED'
                    ? 'Add VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY in Settings -> Secrets, then execute supabase/migrations/001_valco_schema.sql in your Supabase SQL Editor.'
                    : error}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] sm:h-9 px-4 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817] shrink-0 self-start"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Connection</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <Outlet />
      </main>

      {/* Mobile Floating Cart Summary Bar (only when cart has items & not already on checkout) */}
      {showFloatingCart && (
        <div className="sm:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-30">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={`w-full min-h-[48px] px-4 rounded-xl bg-[#3D2817] text-[#FAF6F0] shadow-lg flex items-center justify-between gap-2 text-sm font-medium transition-transform duration-200 touch-manipulation ${
              cartBumping ? 'scale-[1.03] ring-2 ring-[#C98A3E]' : 'scale-100'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <ShoppingBag className="w-4 h-4 text-[#C98A3E] shrink-0" />
              <span className="truncate">
                View Cart ({itemCount} {itemCount === 1 ? 'item' : 'items'})
              </span>
            </span>
            <span className="font-mono tabular-nums font-semibold shrink-0">{formatPhp(subtotal)}</span>
          </button>
        </div>
      )}

      {/* Footer */}
      <footer
        id="contact"
        className={`bg-[#3D2817] text-[#FAF6F0] mt-16 sm:mt-20 ${showFloatingCart ? 'pb-20 sm:pb-0' : ''}`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 sm:gap-10">
          <div>
            <h3 className="font-serif text-2xl font-semibold text-white">
              {settings?.cafeName || 'VALCO Cafe'}
            </h3>
            <p className="mt-3 text-sm text-[#E8DDD0]/85 leading-relaxed">
              {settings?.tagline || 'Good Food. Great Coffee. Better Moments.'} Comfort meals,
              crafted coffee, group dining, party platters, and mobile event drink catering.
            </p>
            <div className="mt-5 flex items-center gap-4 text-sm text-[#E8DDD0]">
              <a
                href={settings?.facebookUrl || 'https://facebook.com'}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 hover:underline hover:text-white"
              >
                Facebook
              </a>
              <span className="text-[#C98A3E]" aria-hidden="true">
                ·
              </span>
              <a
                href={settings?.instagramUrl || 'https://instagram.com'}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 hover:underline hover:text-white"
              >
                Instagram
              </a>
            </div>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-[#C98A3E] tracking-wide mb-3">
              Visit & Contact
            </h4>
            <ul className="space-y-3 text-sm text-[#E8DDD0]/90">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <span>{settings?.address || 'Valencia City, Bukidnon'}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <span>{settings?.phoneNumber || '+63 917 000 0000'}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <span>Philippine Standard Time (Asia/Manila)</span>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-[#C98A3E] tracking-wide mb-3">
              Operating Hours
            </h4>
            <dl className="space-y-1.5 text-sm text-[#E8DDD0]/90">
              {(data?.hours || []).map((h) => (
                <div key={h.dayOfWeek} className="flex items-center justify-between gap-3">
                  <dt className="text-[#E8DDD0]/75">{h.dayName}</dt>
                  <dd className="font-mono text-xs tabular-nums">
                    {h.isOpen
                      ? `${formatTime12h(h.openTime)} – ${formatTime12h(h.closeTime)}`
                      : 'Closed'}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-[#C98A3E] tracking-wide mb-3">
              Ordering & Payments
            </h4>
            <p className="text-sm text-[#E8DDD0]/85 leading-relaxed">
              Same-day pickup, Valencia City delivery, scheduled pre-orders, group dine-in
              requests, and 24-hour advance party platters.
            </p>
            <p className="mt-3 text-xs text-[#E8DDD0]/75 leading-relaxed">
              Accepted Payments: Cash (Pickup / Delivery / Dine-in), GCash / Maya / QRPh (subject
              to staff verification), and Card at Store.
            </p>
            <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#E8DDD0]">
              <Link to="/track" className="hover:text-white underline-offset-4 hover:underline">
                Track Your Order
              </Link>
              <Link to="/rider" className="hover:text-white underline-offset-4 hover:underline">
                Rider Portal
              </Link>
              <Link to="/admin" className="hover:text-white underline-offset-4 hover:underline">
                Staff Admin Portal
              </Link>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 py-5 px-4 text-center text-xs text-[#E8DDD0]/70">
          © {new Date().getFullYear()} {settings?.cafeName || 'VALCO Cafe'}. All indicative menu
          prices in Philippine Pesos (₱) until finalized by management.
        </div>
      </footer>

      {/* Global Cart Slide-Over Drawer */}
      <CartDrawer />

      {/* Auto-popup 1-5 Star Review Modal when an active order is marked completed */}
      <OrderCompletionReviewWatcher />
    </div>
  );
}
