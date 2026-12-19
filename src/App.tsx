/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import type { AuthStatusResponse, CatalogResponse, SafeUser } from './shared/types.ts';
import { apiFetch } from './lib/api.ts';
import { OfflineIndicator } from './lib/pwa.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthView } from './components/AuthView.tsx';
import { CustomerDashboard } from './components/CustomerDashboard.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { PartnerDashboard } from './components/PartnerDashboard.tsx';

type ViewKey = 'landing' | 'auth' | 'dashboard';
type AuthMode = 'login' | 'register' | 'partner';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [view, setView] = useState<ViewKey>('landing');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [pendingServiceId, setPendingServiceId] = useState<number | null>(null);

  const loadCatalog = useCallback(async () => {
    const cat = await apiFetch<CatalogResponse>('/api/catalog');
    setCatalog(cat);
  }, []);

  const boot = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [cat, status] = await Promise.all([
        apiFetch<CatalogResponse>('/api/catalog'),
        apiFetch<AuthStatusResponse>('/api/auth/status'),
      ]);
      setCatalog(cat);
      setAuthStatus(status);
      setUser(status.user);

      // Route strictly based on authenticated role if visiting a dashboard path
      const path = window.location.pathname;
      if (status.user && (path === '/customer' || path === '/partner' || path === '/admin')) {
        setView('dashboard');
        const expected = `/${status.user.role}`;
        if (path !== expected) {
          window.history.replaceState({}, '', expected);
        }
      } else if (path === '/auth' && !status.user) {
        setView('auth');
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach GharSathi server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  const navigate = (nextView: ViewKey, path: string) => {
    setView(nextView);
    window.history.pushState({}, '', path);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenAuth = (mode: AuthMode = 'login') => {
    setAuthMode(mode);
    navigate('auth', '/auth');
  };

  const handleAuthenticated = async (signedInUser: SafeUser) => {
    setUser(signedInUser);
    const status = await apiFetch<AuthStatusResponse>('/api/auth/status');
    setAuthStatus(status);
    navigate('dashboard', `/${signedInUser.role}`);
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    setUser(null);
    setPendingServiceId(null);
    navigate('landing', '/');
  };

  const handleSelectServiceToBook = (serviceId: number) => {
    setPendingServiceId(serviceId);
    if (user?.role === 'customer') {
      navigate('dashboard', '/customer');
    } else if (!user) {
      handleOpenAuth('register');
    } else {
      navigate('dashboard', `/${user.role}`);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-2xl font-extrabold text-[#0F2342]">
            Ghar<span className="text-[#EA580C]">Sathi</span>
          </p>
          <p className="text-sm text-slate-500">Loading Dibrugarh property care portal...</p>
        </div>
      </div>
    );
  }

  if (loadError || !catalog || !authStatus) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center space-y-3">
          <h1 className="font-display text-lg font-bold text-[#0F2342]">Connection Issue</h1>
          <p className="text-sm text-slate-600">{loadError || 'Server unavailable.'}</p>
          <button
            type="button"
            onClick={boot}
            className="rounded-lg bg-[#0F2342] px-4 py-2 text-sm font-semibold text-white hover:bg-[#17325C]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <OfflineIndicator />

      {view === 'auth' && !user && (
        <AuthView
          dataMode={catalog.dataMode}
          adminSetupRequired={authStatus.adminSetupRequired}
          adminSetupTokenRequired={authStatus.adminSetupTokenRequired}
          initialMode={authMode}
          demoHints={authStatus.demoHints}
          onAuthenticated={handleAuthenticated}
          onBack={() => navigate('landing', '/')}
        />
      )}

      {view === 'dashboard' && user?.role === 'customer' && (
        <CustomerDashboard
          user={user}
          catalog={catalog}
          initialServiceId={pendingServiceId}
          onUserUpdated={setUser}
          onLogout={handleLogout}
          onHome={() => navigate('landing', '/')}
        />
      )}

      {view === 'dashboard' && user?.role === 'partner' && (
        <PartnerDashboard
          user={user}
          catalog={catalog}
          onUserUpdated={setUser}
          onLogout={handleLogout}
          onHome={() => navigate('landing', '/')}
        />
      )}

      {view === 'dashboard' && user?.role === 'admin' && (
        <AdminDashboard
          user={user}
          catalog={catalog}
          onCatalogRefresh={loadCatalog}
          onLogout={handleLogout}
          onHome={() => navigate('landing', '/')}
        />
      )}

      {(view === 'landing' || (view === 'dashboard' && !user)) && (
        <LandingPage
          catalog={catalog}
          user={user}
          onOpenAuth={handleOpenAuth}
          onOpenDashboard={() => user && navigate('dashboard', `/${user.role}`)}
          onSelectServiceToBook={handleSelectServiceToBook}
        />
      )}
    </>
  );
}
