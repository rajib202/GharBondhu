/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthStatusResponse, CatalogResponse, LocationPreference, SafeUser } from './shared/types.ts';
import { apiFetch } from './lib/api.ts';
import { OfflineIndicator } from './lib/pwa.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthView } from './components/AuthView.tsx';
import { CustomerDashboard } from './components/CustomerDashboard.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { LocationSelectorModal, loadSavedLocation, saveLocationPref } from './components/LocationSelector.tsx';
import { PartnerDashboard } from './components/PartnerDashboard.tsx';

type ViewKey = 'landing' | 'auth' | 'dashboard';
type AuthMode = 'login' | 'register' | 'partner';

const DASHBOARD_PATHS = new Set(['/customer', '/partner', '/admin', '/city-admin']);

function dashboardPathForRole(role: SafeUser['role']) {
  return role === 'city_admin' ? '/admin' : `/${role}`;
}

function normalizePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

function resolveRouteView(pathname: string, currentUser: SafeUser | null): { view: ViewKey; redirectPath?: string } {
  const normalized = normalizePath(pathname || '/');
  if (DASHBOARD_PATHS.has(normalized)) {
    if (currentUser) {
      const expected = dashboardPathForRole(currentUser.role);
      return { view: 'dashboard', redirectPath: normalized !== expected ? expected : undefined };
    }
    return { view: 'landing' };
  }
  if (normalized === '/auth') {
    if (currentUser) {
      return { view: 'dashboard', redirectPath: dashboardPathForRole(currentUser.role) };
    }
    return { view: 'auth' };
  }
  return { view: 'landing' };
}

function isAuthMode(value: unknown): value is AuthMode {
  return value === 'login' || value === 'register' || value === 'partner';
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [view, setView] = useState<ViewKey>('landing');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [pendingServiceId, setPendingServiceId] = useState<number | null>(null);
  const [pendingProviderId, setPendingProviderId] = useState<number | null>(null);
  const [location, setLocation] = useState<LocationPreference | null>(null);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const userRef = useRef<SafeUser | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const loadCatalog = useCallback(async (pref?: LocationPreference | null) => {
    const target = pref === undefined ? location : pref;
    const params = new URLSearchParams();
    if (target?.cityId) params.set('cityId', String(target.cityId));
    if (target?.serviceAreaId) params.set('serviceAreaId', String(target.serviceAreaId));
    const qs = params.toString();
    const cat = await apiFetch<CatalogResponse>(`/api/catalog${qs ? `?${qs}` : ''}`);
    setCatalog(cat);
    return cat;
  }, [location]);

  const boot = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [initialCat, status] = await Promise.all([
        apiFetch<CatalogResponse>('/api/catalog'),
        apiFetch<AuthStatusResponse>('/api/auth/status'),
      ]);
      const saved = loadSavedLocation(initialCat.cities);
      setLocation(saved);
      if (saved) {
        const params = new URLSearchParams({ cityId: String(saved.cityId) });
        if (saved.serviceAreaId) params.set('serviceAreaId', String(saved.serviceAreaId));
        const scopedCat = await apiFetch<CatalogResponse>(`/api/catalog?${params.toString()}`);
        setCatalog(scopedCat);
      } else {
        setCatalog(initialCat);
      }
      setAuthStatus(status);
      setUser(status.user);
      userRef.current = status.user;

      const resolved = resolveRouteView(window.location.pathname, status.user);
      setView(resolved.view);
      if (resolved.redirectPath) {
        window.history.replaceState(window.history.state, '', resolved.redirectPath);
      } else if (resolved.view === 'auth' && isAuthMode(window.history.state?.authMode)) {
        setAuthMode(window.history.state.authMode);
      } else if (!saved && !status.user) {
        // Prompt new visitors to choose their city on first load without blocking interaction
        setLocationModalOpen(false);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach GharBondhu server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const resolved = resolveRouteView(window.location.pathname, userRef.current);
      setView(resolved.view);
      if (resolved.view === 'auth' && isAuthMode(event.state?.authMode)) {
        setAuthMode(event.state.authMode);
      }
      if (resolved.redirectPath) {
        window.history.replaceState(event.state, '', resolved.redirectPath);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const handleSelectLocation = async (pref: LocationPreference) => {
    setLocation(pref);
    saveLocationPref(pref);
    await loadCatalog(pref).catch(() => {});
  };

  const navigate = (nextView: ViewKey, path: string, state?: Record<string, unknown>) => {
    setView(nextView);
    const current = normalizePath(window.location.pathname || '/');
    const target = normalizePath(path);
    if (current !== target) {
      window.history.pushState(state ?? { view: nextView }, '', path);
    } else if (state) {
      window.history.replaceState(state, '', path);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenAuth = (mode: AuthMode = 'login') => {
    setAuthMode(mode);
    navigate('auth', '/auth', { view: 'auth', authMode: mode });
  };

  const handleAuthenticated = async (signedInUser: SafeUser) => {
    setUser(signedInUser);
    userRef.current = signedInUser;
    const status = await apiFetch<AuthStatusResponse>('/api/auth/status');
    setAuthStatus(status);
    navigate('dashboard', dashboardPathForRole(signedInUser.role));
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    setUser(null);
    userRef.current = null;
    setPendingServiceId(null);
    setPendingProviderId(null);
    navigate('landing', '/');
  };

  const handleSelectServiceToBook = (serviceId: number, providerId?: number) => {
    setPendingServiceId(serviceId);
    setPendingProviderId(providerId ?? null);
    if (user?.role === 'customer') {
      navigate('dashboard', '/customer');
    } else if (!user) {
      handleOpenAuth('register');
    } else {
      navigate('dashboard', dashboardPathForRole(user.role));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-2xl font-extrabold text-[#0F2342]">
            Ghar<span className="text-[#EA580C]">Bondhu</span>
          </p>
          <p className="text-sm text-slate-500">Loading your city&apos;s home services marketplace...</p>
        </div>
      </div>
    );
  }

  if (loadError || !catalog || !authStatus) {
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-3 shadow-sm">
          <p className="font-display text-xl font-extrabold text-[#0F2342]">
            Ghar<span className="text-[#EA580C]">Bondhu</span>
          </p>
          <h1 className="font-display text-lg font-bold text-[#0F2342]">
            {offline ? 'You are offline' : 'Connection Issue'}
          </h1>
          <p className="text-sm text-slate-600">
            {offline
              ? 'Please reconnect to Wi-Fi or mobile data to load live services, bookings, and reports.'
              : loadError || 'Server unavailable.'}
          </p>
          <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
            Private customer data and photos are never saved in public offline caches.
          </p>
          <button
            type="button"
            onClick={boot}
            className="w-full rounded-lg bg-[#0F2342] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <OfflineIndicator />

      <LocationSelectorModal
        open={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        cities={catalog.cities}
        selected={location}
        onSelect={handleSelectLocation}
      />

      {view === 'auth' && !user && (
        <AuthView
          dataMode={catalog.dataMode}
          cities={catalog.cities}
          services={catalog.services}
          defaultCityId={location?.cityId ?? catalog.cities[0]?.id ?? null}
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
          location={location}
          onOpenLocationModal={() => setLocationModalOpen(true)}
          initialServiceId={pendingServiceId}
          initialProviderId={pendingProviderId}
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

      {view === 'dashboard' && (user?.role === 'admin' || user?.role === 'city_admin') && (
        <AdminDashboard
          user={user}
          catalog={catalog}
          onCatalogRefresh={() => loadCatalog(location).then(() => undefined)}
          onLogout={handleLogout}
          onHome={() => navigate('landing', '/')}
        />
      )}

      {(view === 'landing' || (view === 'dashboard' && !user)) && (
        <LandingPage
          catalog={catalog}
          user={user}
          location={location}
          onOpenLocationModal={() => setLocationModalOpen(true)}
          onOpenAuth={handleOpenAuth}
          onOpenDashboard={() => user && navigate('dashboard', dashboardPathForRole(user.role))}
          onSelectServiceToBook={handleSelectServiceToBook}
        />
      )}
    </>
  );
}
