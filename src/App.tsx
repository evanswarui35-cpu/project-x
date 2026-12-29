import { useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  Package,
  Receipt,
  Settings,
  Shield,
  Smartphone,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type { SessionContext } from './shared/types.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { PublicTrackPage } from './components/PublicTrackPage.tsx';
import { OnboardingModal } from './components/OnboardingModal.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { OrdersModule } from './components/OrdersModule.tsx';
import { DriversModule } from './components/DriversModule.tsx';
import { FleetModule } from './components/FleetModule.tsx';
import { TrackingModule } from './components/TrackingModule.tsx';
import { CustomersModule } from './components/CustomersModule.tsx';
import { PaymentsModule } from './components/PaymentsModule.tsx';
import { ExpensesModule } from './components/ExpensesModule.tsx';
import { ReportsModule } from './components/ReportsModule.tsx';
import { SubscriptionModule } from './components/SubscriptionModule.tsx';
import { NotificationsModule, SettingsModule } from './components/NotificationsSettingsModule.tsx';
import { DriverMobileView } from './components/DriverMobileView.tsx';
import { SuperAdminPanel } from './components/SuperAdminPanel.tsx';

type NavKey =
  | 'dashboard'
  | 'orders'
  | 'drivers'
  | 'fleet'
  | 'tracking'
  | 'customers'
  | 'payments'
  | 'expenses'
  | 'reports'
  | 'notifications'
  | 'subscription'
  | 'settings'
  | 'driver_portal'
  | 'super_admin';

function readTrackTokenFromHash(): string | null {
  const hash = window.location.hash;
  if (hash.startsWith('#/track/')) {
    return hash.slice('#/track/'.length).split('?')[0] || null;
  }
  return null;
}

export default function App() {
  const [trackToken, setTrackToken] = useState<string | null>(() => readTrackTokenFromHash());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [session, setSession] = useState<SessionContext | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [selectedBizId, setSelectedBizId] = useState<number | null>(null);
  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openCreateOrder, setOpenCreateOrder] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    const onHash = () => setTrackToken(readTrackTokenFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadSession = useCallback(async (overrideBizId?: number | null) => {
    if (!auth.currentUser) {
      setSession(null);
      return;
    }
    setSessionLoading(true);
    setAuthError('');
    try {
      const headers: Record<string, string> = {};
      const bizId = overrideBizId ?? selectedBizId;
      if (bizId) headers['x-business-id'] = String(bizId);

      const res = await authFetch('/api/me', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load your account.');
      setSession(data);
      if (data.activeBusiness) {
        setSelectedBizId(data.activeBusiness.id);
        if (data.activeRole === 'driver') {
          setActiveNav('driver_portal');
        }
      } else if (data.user.isSuperAdmin) {
        setActiveNav('super_admin');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reach DispatchPro servers.');
    } finally {
      setSessionLoading(false);
    }
  }, [selectedBizId]);

  useEffect(() => {
    if (firebaseUser) {
      loadSession();
    } else {
      setSession(null);
    }
  }, [firebaseUser]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.';
      setAuthError(message);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setSession(null);
    setSelectedBizId(null);
    setActiveNav('dashboard');
  };

  if (trackToken) {
    return (
      <PublicTrackPage
        token={trackToken}
        onBack={() => {
          window.location.hash = '';
          setTrackToken(null);
        }}
      />
    );
  }

  if (!authReady || (firebaseUser && sessionLoading && !session)) {
    return (
      <div className="min-h-screen bg-[#0B1528] text-white flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display text-2xl font-bold">DispatchPro</p>
          <p className="text-sm text-slate-400">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LandingPage onSignIn={handleSignIn} signingIn={signingIn} authError={authError} />;
  }

  // If authenticated but no business workspace yet (or explicitly creating one)
  if (session && ((showOnboarding && !session.activeBusiness) || (!session.activeBusiness && !session.user.isSuperAdmin))) {
    return (
      <OnboardingModal
        userEmail={session.user.email}
        userName={session.user.fullName}
        onComplete={() => {
          setShowOnboarding(false);
          setActiveNav('dashboard');
          loadSession();
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md w-full space-y-4">
          <h1 className="font-display text-xl font-bold text-[#0B1528]">Unable to load session</h1>
          <p className="text-sm text-red-700">{authError || 'Please try signing in again.'}</p>
          <div className="flex gap-3">
            <button type="button" onClick={() => loadSession()} className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">
              Retry
            </button>
            <button type="button" onClick={handleSignOut} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const biz = session.activeBusiness;
  const role = session.activeRole;
  const isOwner = role === 'owner';
  const isManagerOrOwner = role === 'owner' || role === 'manager';

  const navItems: Array<{ key: NavKey; label: string; icon: typeof LayoutDashboard; show: boolean }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, show: isManagerOrOwner && !!biz },
    { key: 'orders', label: 'Orders', icon: Package, show: isManagerOrOwner && !!biz },
    { key: 'drivers', label: 'Drivers', icon: UserCheck, show: isManagerOrOwner && !!biz },
    { key: 'fleet', label: 'Fleet & Service', icon: Truck, show: isManagerOrOwner && !!biz },
    { key: 'tracking', label: 'Tracking Map', icon: MapIcon, show: isManagerOrOwner && !!biz },
    { key: 'customers', label: 'Customers', icon: Users, show: isManagerOrOwner && !!biz },
    { key: 'payments', label: 'Payments', icon: Wallet, show: isManagerOrOwner && !!biz },
    { key: 'expenses', label: 'Expenses', icon: Receipt, show: isManagerOrOwner && !!biz },
    { key: 'reports', label: 'Reports', icon: BarChart3, show: isManagerOrOwner && !!biz },
    { key: 'notifications', label: 'Notifications', icon: Bell, show: !!biz },
    { key: 'subscription', label: 'Subscription', icon: CreditCard, show: isManagerOrOwner && !!biz },
    { key: 'settings', label: 'Settings & Team', icon: Settings, show: isManagerOrOwner && !!biz },
    { key: 'driver_portal', label: 'Driver Portal', icon: Smartphone, show: !!biz },
    { key: 'super_admin', label: 'Super Admin', icon: Shield, show: session.user.isSuperAdmin },
  ];

  const visibleNav = navItems.filter((n) => n.show);
  const currentLabel = visibleNav.find((n) => n.key === activeNav)?.label ?? 'DispatchPro';

  const navigate = (key: string) => {
    setActiveNav(key as NavKey);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F6F8FA] flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Deep Navy Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#0B1528] text-slate-200 flex flex-col shrink-0 transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between">
          <div>
            <p className="font-display text-lg font-bold text-white leading-tight">DispatchPro</p>
            <p className="text-[11px] text-slate-400 truncate max-w-[170px]">
              {biz ? biz.name : 'Platform Admin'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-600/20 text-teal-300'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          {session.subscription && biz && (
            <div className="text-xs text-slate-400">
              <p className="font-medium text-slate-200">{session.subscription.plan.name} Plan</p>
              <p className="capitalize">{session.subscription.status} · KES</p>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{session.user.fullName || session.user.email}</p>
              <p className="text-[11px] text-slate-400 capitalize">{session.user.isSuperAdmin ? 'Super Admin' : role || 'Account'}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="p-2 text-slate-400 hover:text-white rounded-md hover:bg-white/10 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0B1528] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">{biz ? biz.name : 'Platform'}</span>
              <span className="text-slate-400 mx-2 hidden sm:inline">/</span>
              <span className="font-semibold text-[#0B1528]">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!biz && session.user.isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowOnboarding(true)}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
              >
                Create business
              </button>
            )}
            {biz && isManagerOrOwner && activeNav !== 'orders' && (
              <button
                type="button"
                onClick={() => {
                  setOpenCreateOrder(true);
                  setActiveNav('orders');
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1528] hover:bg-[#13223D] rounded-md whitespace-nowrap cursor-pointer"
              >
                New order
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {!biz && activeNav === 'super_admin' && <SuperAdminPanel />}
          {biz && activeNav === 'dashboard' && (
            <DashboardView
              businessId={biz.id}
              isOwner={isOwner}
              onNavigate={navigate}
              onCreateOrder={() => {
                setOpenCreateOrder(true);
                setActiveNav('orders');
              }}
            />
          )}
          {biz && activeNav === 'orders' && (
            <OrdersModule
              businessId={biz.id}
              openCreateInitially={openCreateOrder}
              onCreateConsumed={() => setOpenCreateOrder(false)}
            />
          )}
          {biz && activeNav === 'drivers' && <DriversModule businessId={biz.id} />}
          {biz && activeNav === 'fleet' && (
            <FleetModule businessId={biz.id} onUpgrade={() => setActiveNav('subscription')} />
          )}
          {biz && activeNav === 'tracking' && <TrackingModule businessId={biz.id} />}
          {biz && activeNav === 'customers' && <CustomersModule businessId={biz.id} />}
          {biz && activeNav === 'payments' && <PaymentsModule businessId={biz.id} isOwner={isOwner} />}
          {biz && activeNav === 'expenses' && (
            <ExpensesModule businessId={biz.id} onUpgrade={() => setActiveNav('subscription')} />
          )}
          {biz && activeNav === 'reports' && <ReportsModule businessId={biz.id} />}
          {biz && activeNav === 'notifications' && <NotificationsModule businessId={biz.id} />}
          {biz && activeNav === 'subscription' && (
            <SubscriptionModule businessId={biz.id} isOwner={isOwner} onChanged={() => loadSession(biz.id)} />
          )}
          {biz && activeNav === 'settings' && (
            <SettingsModule businessId={biz.id} isOwner={isOwner} onUpdated={() => loadSession(biz.id)} />
          )}
          {biz && activeNav === 'driver_portal' && <DriverMobileView businessId={biz.id} />}
          {biz && activeNav === 'super_admin' && session.user.isSuperAdmin && <SuperAdminPanel />}
        </main>
      </div>
    </div>
  );
}
