import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Wrench,
} from 'lucide-react';
import {
  MARKETPLACE_CATEGORIES,
  type CatalogResponse,
  type LocationPreference,
  type MarketplaceCategory,
  type SafeUser,
} from '../shared/types.ts';
import { apiFetch, formatINR } from '../lib/api.ts';
import { PWAInstallButton } from '../lib/pwa.tsx';
import { LocationTriggerButton } from './LocationSelector.tsx';
import { BrandMark, DemoModeNotice, Modal, SafeImage, WhatsAppLink } from './ui/Primitives.tsx';

interface LandingPageProps {
  catalog: CatalogResponse;
  user: SafeUser | null;
  location: LocationPreference | null;
  onOpenLocationModal: () => void;
  onOpenAuth: (mode?: 'login' | 'register' | 'partner') => void;
  onOpenDashboard: () => void;
  onSelectServiceToBook: (serviceId: number, providerId?: number) => void;
}

const CATEGORY_META: Record<MarketplaceCategory, { subtitle: string; icon: React.ReactNode }> = {
  'HOME MAINTENANCE': {
    subtitle: 'Plumbing, electrical, AC, carpentry & repairs',
    icon: <Wrench className="h-5 w-5 text-[#EA580C]" />,
  },
  'HOME CLEANING': {
    subtitle: 'Deep home, kitchen, bathroom & tank cleaning',
    icon: <Sparkles className="h-5 w-5 text-[#EA580C]" />,
  },
  'PROPERTY MANAGEMENT': {
    subtitle: 'Inspections, monthly watch & tenant handovers',
    icon: <Building2 className="h-5 w-5 text-[#EA580C]" />,
  },
  'OTHER SERVICES': {
    subtitle: 'Pest control, shifting, renovation & lawn care',
    icon: <ClipboardCheck className="h-5 w-5 text-[#EA580C]" />,
  },
};

export const LandingPage: React.FC<LandingPageProps> = ({
  catalog,
  user,
  location,
  onOpenLocationModal,
  onOpenAuth,
  onOpenDashboard,
  onSelectServiceToBook,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [maxPriceFilter, setMaxPriceFilter] = useState<string>('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqName, setReqName] = useState(user?.fullName || '');
  const [reqPhone, setReqPhone] = useState(user?.phone || '');
  const [reqCity, setReqCity] = useState(location?.cityName || '');
  const [reqArea, setReqArea] = useState(location?.serviceAreaName || '');
  const [reqService, setReqService] = useState('');
  const [reqNotes, setReqNotes] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqSuccess, setReqSuccess] = useState('');
  const [reqError, setReqError] = useState('');

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const maxP = maxPriceFilter ? Number(maxPriceFilter) : null;
    return catalog.services.filter((s) => {
      if (selectedCategory !== 'ALL' && s.category !== selectedCategory) return false;
      if (q && !`${s.name} ${s.category} ${s.summary}`.toLowerCase().includes(q)) return false;
      const effectivePrice = s.cityPrice ?? s.basePrice;
      if (maxP && s.pricingType === 'fixed' && effectivePrice > maxP) return false;
      return true;
    });
  }, [catalog.services, searchQuery, selectedCategory, maxPriceFilter]);

  const popularServices = useMemo(() => filteredServices.slice(0, 8), [filteredServices]);

  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.providers.filter((p) => {
      if (selectedCategory !== 'ALL') {
        const hasCat = catalog.services.some(
          (s) => s.category === selectedCategory && p.serviceIds.includes(s.id)
        );
        if (!hasCat) return false;
      }
      if (q) {
        const hay = `${p.fullName} ${p.primarySkill} ${p.serviceNames.join(' ')} ${p.approvedAreaNames.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog.providers, catalog.services, searchQuery, selectedCategory]);

  const submitAreaRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqSubmitting(true);
    setReqError('');
    setReqSuccess('');
    try {
      await apiFetch('/api/service-area-requests', {
        method: 'POST',
        body: JSON.stringify({
          requesterName: reqName,
          requesterPhone: reqPhone,
          cityId: location?.cityId ?? null,
          cityName: reqCity || location?.cityName || 'Assam',
          serviceAreaId: location?.serviceAreaId ?? null,
          areaName: reqArea || 'My Neighborhood',
          serviceName: reqService || searchQuery || 'Home Services',
          notes: reqNotes,
        }),
      });
      setReqSuccess('Thank you! Your request has been logged. We will notify you as we expand verified coverage in your area.');
      setReqNotes('');
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setReqSubmitting(false);
    }
  };

  return (
    <div id="top" className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <DemoModeNotice dataMode={catalog.dataMode} />

      {/* Header with Location Selector */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <a href="#top" className="shrink-0 whitespace-nowrap" aria-label="GharBondhu Home">
              <BrandMark />
            </a>
            <LocationTriggerButton location={location} onClick={onOpenLocationModal} />
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#categories" className="hover:text-[#0F2342] whitespace-nowrap">Services</a>
            <a href="#providers" className="hover:text-[#0F2342] whitespace-nowrap">Local Pros</a>
            <a href="#plans" className="hover:text-[#0F2342] whitespace-nowrap">Property Plans</a>
            <a href="#how-it-works" className="hover:text-[#0F2342] whitespace-nowrap">How It Works</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            {user ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="rounded-lg bg-[#0F2342] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#17325C] whitespace-nowrap"
              >
                Dashboard
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold text-[#0F2342] hover:bg-slate-100 whitespace-nowrap"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="rounded-lg bg-[#EA580C] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#C2410C] whitespace-nowrap"
                >
                  Book Now
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero with City Search */}
      <section className="relative bg-[#0F2342] text-white overflow-hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">
              {location
                ? `Serving ${location.cityName}${location.serviceAreaName ? ` · ${location.serviceAreaName}` : ''}, Assam`
                : `Now live across ${catalog.cities.length} Assam cities`}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold leading-[1.1] tracking-tight text-balance">
              Your City. Your Services. Your Trusted Partner.
            </h1>
            <p className="max-w-2xl text-base text-slate-300 leading-relaxed">
              GharBondhu connects homeowners, families, and outstation landlords with verified local technicians and full-service property care across Assam.
            </p>

            {/* City + Service Search Bar */}
            <div className="mt-4 flex flex-col sm:flex-row gap-2 rounded-xl bg-white p-2 shadow-lg">
              <button
                type="button"
                onClick={onOpenLocationModal}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-[#0F2342] hover:bg-slate-100 sm:w-48 shrink-0"
              >
                <MapPin className="h-4 w-4 text-[#EA580C] shrink-0" />
                <span className="truncate">{location?.cityName || 'Choose City'}</span>
              </button>
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search plumbing, AC service, cleaning, inspection..."
                  className="w-full rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <a
                href="#services"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#EA580C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] shrink-0"
              >
                Explore
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> {catalog.cities.length} Launch Cities</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Verified Local Pros</span>
              <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-emerald-400" /> Transparent City Pricing</span>
              <WhatsAppLink
                phone={catalog.whatsappNumber}
                message={`Hello GharBondhu${location ? ` ${location.cityName}` : ''}, I would like to enquire about home services or property management.`}
                label="WhatsApp Help"
                className="inline-flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 font-semibold"
              />
            </div>
          </div>

          <div className="lg:col-span-5 hidden lg:block">
            <div className="aspect-[4/3] rounded-2xl overflow-hidden border border-white/15 shadow-2xl">
              <SafeImage
                src="/src/assets/images/hero_dibrugarh_home_1797656572749.jpg"
                alt="Modern Assam home cared for by GharBondhu"
                fallbackTitle="GharBondhu Home Services"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Launch Cities Strip */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex items-center gap-3 overflow-x-auto">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0">Active Cities:</span>
          {catalog.cities.map((c) => {
            const active = location?.cityId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={onOpenLocationModal}
                className={`rounded-lg border px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#EA580C] bg-[#FFF7ED] text-[#C2410C]'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {c.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setRequestOpen(true)}
            className="text-xs font-semibold text-[#EA580C] hover:underline whitespace-nowrap shrink-0 ml-auto"
          >
            Request your area →
          </button>
        </div>
      </section>

      {/* Service Categories */}
      <section id="categories" className="mx-auto max-w-7xl w-full px-4 sm:px-6 py-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">Service Categories</p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0F2342]">
              Complete home care for {location?.cityName || 'your city'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={maxPriceFilter}
              onChange={(e) => setMaxPriceFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              aria-label="Filter by maximum price"
            >
              <option value="">Any price</option>
              <option value="500">Under ₹500</option>
              <option value="1000">Under ₹1,000</option>
              <option value="2000">Under ₹2,000</option>
            </select>
            {selectedCategory !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className="text-xs font-semibold text-[#EA580C] hover:underline"
              >
                Clear filter
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {MARKETPLACE_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            const count = catalog.services.filter((s) => s.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(active ? 'ALL' : cat)}
                className={`rounded-xl border p-5 text-left transition-all ${
                  active
                    ? 'border-[#EA580C] bg-[#FFF7ED] shadow-sm'
                    : 'border-slate-200 bg-white hover:border-[#0F2342]/30 hover:shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="h-10 w-10 rounded-lg bg-[#FFF7ED] flex items-center justify-center">
                    {CATEGORY_META[cat].icon}
                  </div>
                  <span className="text-xs font-semibold text-slate-500">{count} services</span>
                </div>
                <p className="mt-3 font-display text-sm font-bold text-[#0F2342]">{cat}</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">{CATEGORY_META[cat].subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Popular & Filtered Services */}
      <section id="services" className="mx-auto max-w-7xl w-full px-4 sm:px-6 pb-12">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F2342]">
              {selectedCategory === 'ALL' ? 'Popular Services' : selectedCategory}
            </h2>
            <p className="text-xs text-slate-500">
              {location
                ? `Showing city-specific rates for ${location.cityName}${location.serviceAreaName ? ` (${location.serviceAreaName})` : ''}.`
                : 'Select your city above for exact local pricing and provider availability.'}
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">{filteredServices.length} available</span>
        </div>

        {filteredServices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="font-display text-base font-semibold text-[#0F2342]">No services match your current filter</p>
            <p className="mt-1 text-sm text-slate-500">
              We&apos;re expanding quickly across Assam. Let us know what you need in your neighborhood.
            </p>
            <button
              type="button"
              onClick={() => setRequestOpen(true)}
              className="mt-4 rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C]"
            >
              Request Service in Your Area
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {popularServices.map((svc) => {
              const price = svc.cityPrice ?? svc.basePrice;
              const unavailable = svc.isAvailableInCity === false;
              return (
                <article
                  key={svc.id}
                  className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden hover:shadow-md transition-shadow"
                >
                  <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                    <SafeImage src={svc.imageUrl} alt={svc.name} fallbackTitle={svc.name} />
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#EA580C]">{svc.category}</p>
                    <h3 className="mt-1 font-display text-base font-bold text-[#0F2342]">{svc.name}</h3>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2 flex-1">{svc.summary}</p>
                    <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-100">
                      <div>
                        <p className="text-sm font-bold text-[#0F2342]">
                          {svc.pricingType === 'quotation' && price === 0 ? 'Custom Quote' : formatINR(price)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {svc.pricingType === 'quotation' ? 'Quote after visit' : svc.priceUnit}
                        </p>
                      </div>
                      {unavailable ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReqService(svc.name);
                            setRequestOpen(true);
                          }}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          Request Area
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectServiceToBook(svc.id)}
                          className="rounded-lg bg-[#0F2342] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#17325C]"
                        >
                          Book
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Top-Rated Local Professionals */}
      <section id="providers" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">Verified Professionals</p>
              <h2 className="mt-1 font-display text-2xl font-bold text-[#0F2342]">
                Top-rated local pros{location ? ` in ${location.cityName}` : ''}
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenLocationModal}
              className="text-xs font-semibold text-[#0F2342] hover:text-[#EA580C]"
            >
              Change city to view more →
            </button>
          </div>

          {filteredProviders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <p className="text-sm font-semibold text-[#0F2342]">
                We are currently onboarding verified providers in {location?.serviceAreaName || location?.cityName || 'this area'}.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Submit a request and our operations desk will match you or notify you as soon as a local pro is live.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRequestOpen(true)}
                  className="rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C]"
                >
                  Request Service in Your Area
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('partner')}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F2342] hover:bg-slate-50"
                >
                  Become a Local Provider
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProviders.map((pro) => (
                <div key={pro.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <div className="h-14 w-14 rounded-xl overflow-hidden shrink-0 bg-slate-100">
                      <SafeImage src={pro.profilePhotoUrl} alt={pro.fullName} fallbackTitle={pro.fullName[0]} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-[#0F2342] truncate">{pro.fullName}</h3>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 shrink-0">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {pro.ratingAvg > 0 ? pro.ratingAvg.toFixed(1) : 'New'}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#EA580C] truncate">{pro.primarySkill}</p>
                      <p className="text-[11px] text-slate-500">
                        {pro.cityName} · {pro.experienceYears} yrs exp · {pro.completedJobs} jobs done
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{pro.bio}</p>
                  <p className="text-[11px] text-slate-500">
                    <strong>Approved areas:</strong> {pro.approvedAreaNames.slice(0, 3).join(', ') || pro.cityName}
                  </p>
                  <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      {pro.startingPrice > 0 ? `From ${formatINR(pro.startingPrice)}` : 'Custom quote'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectServiceToBook(pro.serviceIds[0] || catalog.services[0]?.id, pro.id)}
                      className="rounded-lg bg-[#0F2342] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#17325C]"
                    >
                      Book Provider
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Property Management Subscriptions (Preserved Feature!) */}
      <section id="plans" className="mx-auto max-w-7xl w-full px-4 sm:px-6 py-12">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">Property Management Plans</p>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0F2342]">
            Own a home or rental in another city?
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Starting prices shown below are configurable by the GharBondhu admin based on property size. Subscriptions activate after manual UPI or cash payment verification.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {catalog.plans.map((plan) => (
            <div key={plan.id} className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col">
              <h3 className="font-display text-xl font-bold text-[#0F2342]">{plan.name}</h3>
              <p className="mt-1 text-sm text-slate-500">{plan.tagline}</p>
              <p className="mt-4 font-display text-3xl font-extrabold text-[#0F2342]">
                {formatINR(plan.defaultMonthlyPrice)}
                <span className="text-sm font-medium text-slate-500"> / month</span>
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-600 flex-1">
                {plan.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => (user?.role === 'customer' ? onOpenDashboard() : onOpenAuth('register'))}
                className="mt-6 w-full rounded-lg bg-[#0F2342] py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]"
              >
                Subscribe for Your Property
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* How GharBondhu Works & Reviews */}
      <section id="how-it-works" className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">How GharBondhu Works</p>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#0F2342]">Simple, accountable, city-verified</h2>
          <div className="mt-6 grid grid-cols-1 md:grid-cols-4 gap-5">
            {[
              { step: '01', title: 'Select your city & area', desc: 'See only services, rates, and verified pros active in your exact neighborhood.' },
              { step: '02', title: 'Book or request a quote', desc: 'Pick a preferred slot, choose a local provider, or let our team match the best fit.' },
              { step: '03', title: 'Verified service visit', desc: 'Approved providers upload before/after photos or detailed inspection reports.' },
              { step: '04', title: 'Transparent billing', desc: 'Track invoices, UPI/cash verification, and warranty records from your dashboard.' },
            ].map((item) => (
              <div key={item.step} className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                <span className="font-mono text-xs font-bold text-[#EA580C]">{item.step}</span>
                <h3 className="mt-2 font-display text-base font-bold text-[#0F2342]">{item.title}</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>

          {catalog.recentReviews.length > 0 && (
            <div className="mt-12">
              <h3 className="font-display text-xl font-bold text-[#0F2342] mb-4">Customer Reviews</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {catalog.recentReviews.map((rev) => (
                  <div key={rev.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0F2342]">{rev.customerName} · {rev.cityName}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {rev.rating}.0
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">&ldquo;{rev.comment}&rdquo;</p>
                    <p className="mt-2 text-[11px] text-slate-400">{rev.serviceName} · {rev.providerName}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Become a Service Partner CTA */}
      <section className="mx-auto max-w-7xl w-full px-4 sm:px-6 py-12">
        <div className="rounded-2xl bg-[#0F2342] text-white p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Grow With GharBondhu</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold">
              Are you a skilled technician or property caretaker?
            </h2>
            <p className="mt-2 text-sm text-slate-300 max-w-2xl leading-relaxed">
              Join GharBondhu as a verified local service provider. Set your service areas and rates, receive steady residential jobs, keep 80% of earnings under our standard split, and track confirmed payouts transparently.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('partner')}
                className="rounded-lg bg-[#EA580C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]"
              >
                Register as a Provider
              </button>
              <button
                type="button"
                onClick={() => setRequestOpen(true)}
                className="rounded-lg border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
              >
                Request New City / Area
              </button>
            </div>
          </div>
          <div className="lg:col-span-4 hidden lg:block">
            <div className="aspect-[4/3] rounded-xl overflow-hidden border border-white/15">
              <SafeImage
                src="/src/assets/images/partner_property_care_1797656575296.jpg"
                alt="Verified GharBondhu service professional"
                fallbackTitle="GharBondhu Partner Network"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
            <BrandMark />
            <span>Your City. Your Services. Your Trusted Partner.</span>
          </div>
          <div className="flex items-center gap-4">
            <WhatsAppLink
              phone={catalog.whatsappNumber}
              message={`Hello GharBondhu team, I need assistance in ${location?.cityName || 'Assam'}.`}
              label="WhatsApp Support"
            />
            <span>© {new Date().getFullYear()} GharBondhu · Assam, India</span>
          </div>
        </div>
      </footer>

      {/* Unavailable Service Area Request Modal */}
      <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title="Request Service in Your Area">
        <form onSubmit={submitAreaRequest} className="space-y-4">
          <p className="text-xs text-slate-600">
            Can&apos;t find a service or provider in your neighborhood yet? Submit a quick request and our city operations team will prioritize expansion.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Your Name
              <input type="text" required value={reqName} onChange={(e) => setReqName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Mobile Number
              <input type="tel" required value={reqPhone} onChange={(e) => setReqPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700">
              City
              <input type="text" required value={reqCity} onChange={(e) => setReqCity(e.target.value)} placeholder="e.g., Tinsukia" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Area / Locality
              <input type="text" required value={reqArea} onChange={(e) => setReqArea(e.target.value)} placeholder="e.g., Borguri" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">
            Service Needed
            <input type="text" required value={reqService} onChange={(e) => setReqService(e.target.value)} placeholder="e.g., Deep Cleaning, AC Repair" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Additional Notes (optional)
            <textarea rows={2} value={reqNotes} onChange={(e) => setReqNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          {reqError && <p className="text-xs text-rose-700">{reqError}</p>}
          {reqSuccess && <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">{reqSuccess}</p>}
          <button
            type="submit"
            disabled={reqSubmitting}
            className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-60"
          >
            {reqSubmitting ? 'Submitting...' : 'Submit Area Request'}
          </button>
        </form>
      </Modal>
    </div>
  );
};
