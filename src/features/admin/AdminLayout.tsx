import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  UtensilsCrossed,
  FolderKanban,
  Package,
  CalendarDays,
  Sparkles,
  Users,
  CreditCard,
  Settings,
  BarChart3,
  LogOut,
  Volume2,
  VolumeX,
  Menu,
  X,
  ExternalLink,
  UserCog,
  Navigation,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../providers/AuthProvider';
import { supabase } from '../../lib/supabase/client';

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
  { to: '/admin/rider-tracking', label: 'Rider Tracking', icon: Navigation },
  { to: '/admin/menu', label: 'Menu Management', icon: UtensilsCrossed },
  { to: '/admin/categories', label: 'Categories', icon: FolderKanban },
  { to: '/admin/platters', label: 'Party Platters', icon: Package },
  { to: '/admin/reservations', label: 'Group Reservations', icon: CalendarDays },
  { to: '/admin/inquiries', label: 'Event Inquiries', icon: Sparkles },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/users', label: 'Users', icon: UserCog, adminOnly: true },
  { to: '/admin/payments', label: 'Payments', icon: CreditCard },
  { to: '/admin/settings', label: 'Store Settings', icon: Settings },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
];

interface AdminRealtimeContextValue {
  lastEventTick: number;
}

const AdminRealtimeContext = createContext<AdminRealtimeContextValue>({ lastEventTick: 0 });
export const useAdminRealtime = () => useContext(AdminRealtimeContext);

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1046.5, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Ignore autoplay restriction until user interacts
  }
}

export function AdminLayout() {
  const { profile, logout, getFreshToken } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [lastEventTick, setLastEventTick] = useState(0);

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const lastNotifiedRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });

  const isAuthorized = profile?.role === 'admin' || profile?.role === 'staff';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  // Lock body scroll & close on Escape when mobile sidebar drawer is open
  useEffect(() => {
    if (!sidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [sidebarOpen]);

  const triggerAdminAlert = (dedupeKey: string, message: string) => {
    const now = Date.now();
    if (lastNotifiedRef.current.key === dedupeKey && now - lastNotifiedRef.current.ts < 2500) {
      return;
    }
    lastNotifiedRef.current = { key: dedupeKey, ts: now };
    setLastEventTick(now);
    toast.info(message);
    if (soundRef.current) playNotificationChime();
  };

  // Primary real-time channel: Supabase Realtime postgres_changes
  useEffect(() => {
    const client = supabase;
    if (!isAuthorized || !client) return;

    const channel = client
      .channel('valco-admin-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders' },
        (payload) => {
          const rec = payload.new as any;
          triggerAdminAlert(
            `order-${rec?.id || rec?.order_reference}`,
            `New order ${rec?.order_reference || ''} received`,
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'reservations' },
        (payload) => {
          const rec = payload.new as any;
          triggerAdminAlert(
            `reservation-${rec?.id || rec?.reference_code}`,
            `New group reservation ${rec?.reference_code || ''}`,
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'party_platter_orders' },
        (payload) => {
          const rec = payload.new as any;
          triggerAdminAlert(
            `platter-${rec?.id || rec?.reference_code}`,
            `New party platter order ${rec?.reference_code || ''}`,
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'event_inquiries' },
        (payload) => {
          const rec = payload.new as any;
          triggerAdminAlert(
            `inquiry-${rec?.id || rec?.reference_code}`,
            `New Drink Station inquiry ${rec?.reference_code || ''}`,
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'payment_proofs' },
        (payload) => {
          const rec = payload.new as any;
          triggerAdminAlert(
            `proof-${rec?.id || rec?.order_id}`,
            'New QR payment proof uploaded for verification',
          );
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [isAuthorized]);

  // Secondary real-time fallback: authenticated Express SSE stream
  useEffect(() => {
    if (!isAuthorized) return;
    let active = true;
    const controller = new AbortController();

    const connect = async () => {
      try {
        const token = await getFreshToken();
        if (!token || !active) return;
        const response = await fetch('/api/admin/events', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) return;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const chunk of parts) {
            const line = chunk.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            try {
              const evt = JSON.parse(line.slice(6));
              if (evt.type && evt.type !== 'connected') {
                triggerAdminAlert(
                  `sse-${evt.type}-${evt.reference || ''}`,
                  evt.summary || `New update: ${evt.reference}`,
                );
              }
            } catch {
              // ignore malformed event chunks
            }
          }
        }
      } catch {
        if (active) {
          setTimeout(() => {
            if (active) void connect();
          }, 5000);
        }
      }
    };

    void connect();
    return () => {
      active = false;
      controller.abort();
    };
  }, [isAuthorized, getFreshToken]);

  return (
    <AdminRealtimeContext.Provider value={{ lastEventTick }}>
      <div className="min-h-[100dvh] bg-[#F7F4EE] text-[#30251D] flex overflow-x-clip">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:sticky lg:top-0 lg:h-[100dvh] lg:self-start bg-white border-r border-[#E8DDD0] shrink-0">
          <div className="h-16 px-5 flex items-center justify-between border-b border-[#E8DDD0] shrink-0">
            <Link to="/admin" className="font-serif text-xl font-bold text-[#3D2817]">
              VALCO Admin
            </Link>
          </div>

          <nav aria-label="Admin navigation" className="flex-1 p-3 space-y-0.5 overflow-y-auto overscroll-contain">
            {ADMIN_NAV.filter((item) => !item.adminOnly || profile?.role === 'admin').map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.exact}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#3D2817] text-[#FAF6F0]'
                        : 'text-[#30251D]/80 hover:bg-[#FAF6F0] hover:text-[#3D2817]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="p-3 border-t border-[#E8DDD0] space-y-2 shrink-0">
            <div className="px-3 py-2 text-xs text-[#82776D] truncate">
              {profile?.fullName || profile?.email}
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-[#A63A2B] hover:bg-[#A63A2B]/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* Mobile & Tablet Sidebar Drawer Overlay */}
        {sidebarOpen && (
          <div
            id="admin-mobile-sidebar"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            className="lg:hidden fixed inset-0 z-50 bg-[#30251D]/55 backdrop-blur-[1px] flex"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSidebarOpen(false);
            }}
          >
            <div className="w-72 max-w-[85vw] bg-white h-[100dvh] flex flex-col border-r border-[#E8DDD0] shadow-2xl pt-safe">
              <div className="h-16 px-4 flex items-center justify-between border-b border-[#E8DDD0] shrink-0">
                <span className="font-serif text-xl font-bold text-[#3D2817] truncate">
                  VALCO Admin
                </span>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close sidebar"
                  className="inline-flex items-center justify-center w-11 h-11 -mr-1.5 rounded-lg text-[#3D2817] hover:bg-[#FAF6F0] touch-manipulation"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Mobile admin navigation" className="flex-1 p-3 space-y-1 overflow-y-auto overscroll-contain">
                {ADMIN_NAV.filter((item) => !item.adminOnly || profile?.role === 'admin').map(
                  (item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.exact}
                        onClick={() => setSidebarOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                            isActive
                              ? 'bg-[#3D2817] text-white'
                              : 'text-[#30251D] hover:bg-[#FAF6F0]'
                          }`
                        }
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    );
                  },
                )}
              </nav>
              <div className="p-3 border-t border-[#E8DDD0] bg-[#FAF6F0]/60 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-1 shrink-0">
                <div className="px-3 py-1.5 text-xs text-[#82776D] truncate">
                  {profile?.fullName || profile?.email}
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium text-[#A63A2B] hover:bg-[#A63A2B]/10 touch-manipulation"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0 overflow-x-clip">
          <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-[#E8DDD0] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open admin menu"
                aria-expanded={sidebarOpen}
                aria-controls="admin-mobile-sidebar"
                className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#E8DDD0] text-[#3D2817] hover:bg-[#FAF6F0] shrink-0 touch-manipulation"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="font-serif text-base font-bold text-[#3D2817] lg:hidden truncate">
                VALCO Admin
              </span>
              <span className="text-sm font-medium text-[#82776D] hidden lg:inline truncate">
                Operations Console
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label={soundEnabled ? 'Mute live order alerts' : 'Enable live order alerts'}
                className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-9 px-2.5 sm:px-3 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817] touch-manipulation"
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#5B7A43]" />
                    <span className="hidden sm:inline">Alerts On</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#82776D]" />
                    <span className="hidden sm:inline">Muted</span>
                  </>
                )}
              </button>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 h-10 sm:h-9 px-2.5 sm:px-3 rounded-lg border border-[#E8DDD0] text-xs font-medium text-[#3D2817] hover:bg-[#FAF6F0] touch-manipulation"
              >
                <span>Store</span>
                <span className="hidden sm:inline -ml-1.5">front</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </div>
          </header>

          <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto min-w-0">
            <Outlet />
          </main>
        </div>
      </div>
    </AdminRealtimeContext.Provider>
  );
}
