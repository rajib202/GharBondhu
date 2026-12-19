import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, MapPin, Menu, Phone, Shield, X } from 'lucide-react';
import type { CatalogResponse, SafeUser, ServiceRecord } from '../shared/types.ts';
import { formatINR } from '../lib/api.ts';
import { PWAInstallButton } from '../lib/pwa.tsx';
import { BrandMark, DemoModeNotice, Modal, SafeImage, WhatsAppLink } from './ui/Primitives.tsx';

const HERO_IMG = '/src/assets/images/hero_dibrugarh_home_1797656572749.jpg';
const WATCH_IMG = '/src/assets/images/partner_property_care_1797656575296.jpg';

interface LandingPageProps {
  catalog: CatalogResponse;
  user: SafeUser | null;
  onOpenAuth: (mode?: 'login' | 'register' | 'partner') => void;
  onOpenDashboard: () => void;
  onSelectServiceToBook: (serviceId: number) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  catalog,
  user,
  onOpenAuth,
  onOpenDashboard,
  onSelectServiceToBook,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [detailService, setDetailService] = useState<ServiceRecord | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    catalog.services.forEach((s) => set.add(s.category));
    return Array.from(set);
  }, [catalog.services]);

  const filteredServices = useMemo(() => {
    if (selectedCategory === 'All') return catalog.services;
    return catalog.services.filter((s) => s.category === selectedCategory);
  }, [catalog.services, selectedCategory]);

  const primaryAction = () => {
    if (user) onOpenDashboard();
    else onOpenAuth('login');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <DemoModeNotice dataMode={catalog.dataMode} />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 h-16">
          <a href="#top" className="shrink-0 whitespace-nowrap" aria-label="GharSathi Home">
            <BrandMark />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Main navigation">
            <a href="#services" className="hover:text-[#0F2342] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Services
            </a>
            <a href="#plans" className="hover:text-[#0F2342] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Plans
            </a>
            <a href="#process" className="hover:text-[#0F2342] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Process
            </a>
            <a href="#contact" className="hover:text-[#0F2342] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={primaryAction}
              className="rounded-lg bg-[#0F2342] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#17325C] transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden rounded-lg p-2 text-slate-700 hover:bg-slate-100"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-col gap-2 text-sm font-medium text-slate-700">
            <a href="#services" onClick={() => setMobileMenuOpen(false)} className="py-2">Services</a>
            <a href="#plans" onClick={() => setMobileMenuOpen(false)} className="py-2">Plans</a>
            <a href="#process" onClick={() => setMobileMenuOpen(false)} className="py-2">Process</a>
            <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="py-2">Contact</a>
          </nav>
        )}
      </header>

      {/* Hero Split */}
      <section id="top" className="bg-white border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EA580C]">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Dibrugarh, Assam
              </p>
              <h1 className="mt-3 font-display text-[clamp(2.2rem,4vw,3.4rem)] font-extrabold leading-[1.08] tracking-tight text-[#0F2342] text-balance">
                Your Property. Our Responsibility.
              </h1>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-600">
                Verified local inspections, monthly property watch visits, and reliable home maintenance across Dibrugarh—built for resident families, landlords, and outstation homeowners.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => (user?.role === 'customer' ? onOpenDashboard() : onOpenAuth('register'))}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#EA580C] px-6 py-3 text-sm font-semibold text-white hover:bg-[#C2410C] transition-colors whitespace-nowrap"
                >
                  Book a Service
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('partner')}
                  className="text-sm font-semibold text-[#0F2342] underline underline-offset-4 hover:text-[#EA580C] transition-colors whitespace-nowrap"
                >
                  Apply as a service partner
                </button>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <PWAInstallButton variant="light" />
                <WhatsAppLink
                  phone={catalog.whatsappNumber}
                  message="Hello GharSathi Dibrugarh, I would like to enquire about property management or home services."
                />
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                <SafeImage
                  src={HERO_IMG}
                  alt="Well-maintained independent residence in Dibrugarh surrounded by greenery"
                  className="h-full w-full object-cover"
                  fallbackTitle="GharSathi Dibrugarh"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#091529]/80 via-[#091529]/30 to-transparent p-5 text-white">
                  <p className="text-xs font-medium text-orange-200">Graham Bazar · Milan Nagar · Chowkidinghee · Boiragimoth</p>
                  <p className="mt-0.5 text-sm font-semibold">Photo-documented visits with written condition reports.</p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column proof strip directly below hero split */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-slate-200 pt-8">
            <div>
              <p className="font-display text-2xl font-bold text-[#0F2342] tabular-nums">10+</p>
              <p className="mt-1 text-xs font-medium text-slate-500">Essential property &amp; repair services</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold text-[#0F2342] tabular-nums">7-Stage</p>
              <p className="mt-1 text-xs font-medium text-slate-500">Tracked booking status history</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold text-[#0F2342] tabular-nums">₹499/mo</p>
              <p className="mt-1 text-xs font-medium text-slate-500">Starting monthly Property Watch range</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold text-[#0F2342] tabular-nums">100%</p>
              <p className="mt-1 text-xs font-medium text-slate-500">Admin-verified local partners</p>
            </div>
          </div>
        </div>
      </section>

      {/* Services Section */}
      <section id="services" className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-[#EA580C]">Dibrugarh Service Catalogue</p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2342]">
              Home care and repairs under one roof
            </h2>
          </div>

          {/* Interactive category filter controls */}
          <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-200/70 p-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-white text-[#0F2342] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F2342]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredServices.map((service, idx) => {
            const hasImage = Boolean(service.imageUrl);
            return (
              <article
                key={service.id}
                className={`group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-[#0F2342]/40 ${
                  idx === 0 && selectedCategory === 'All' ? 'lg:col-span-2 lg:flex-row' : ''
                }`}
              >
                {hasImage ? (
                  <div
                    className={`overflow-hidden bg-slate-100 ${
                      idx === 0 && selectedCategory === 'All'
                        ? 'h-56 lg:h-auto lg:w-1/2 shrink-0'
                        : 'aspect-[4/3] w-full'
                    }`}
                  >
                    <SafeImage
                      src={service.imageUrl}
                      alt={service.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      fallbackTitle={service.name}
                    />
                  </div>
                ) : (
                  <div className="flex h-28 items-end justify-between bg-[#0F2342] p-5 text-white">
                    <span className="font-mono text-xs text-orange-300">
                      {String(service.sortOrder).padStart(2, '0')}
                    </span>
                    <span className="text-xs font-medium text-slate-300">{service.category}</span>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5">
                  <p className="text-xs text-slate-500">
                    {service.category} · {service.durationLabel}
                  </p>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-[#0F2342]">
                    {service.name}
                  </h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{service.summary}</p>
                  <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
                    <div>
                      <span className="font-mono text-base font-bold text-[#0F2342] tabular-nums">
                        {formatINR(service.basePrice)}
                      </span>
                      <span className="ml-1.5 text-xs text-slate-500">{service.priceUnit}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailService(service)}
                      className="text-xs font-semibold text-[#EA580C] hover:text-[#C2410C] transition-colors whitespace-nowrap"
                    >
                      View details →
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Subscription Plans */}
      <section id="plans" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#EA580C]">Monthly Care Plans</p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2342]">
              Ongoing supervision for homes you cannot visit every week
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Starting prices shown below are configurable by the GharSathi admin based on property size. Subscriptions activate after manual UPI or cash payment verification.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            {catalog.plans.map((plan, idx) => {
              const featured = idx === 1;
              return (
                <div
                  key={plan.id}
                  className={`flex flex-col rounded-2xl border p-7 ${
                    featured
                      ? 'border-[#0F2342] bg-[#0F2342] text-white'
                      : 'border-slate-200 bg-[#F8FAFC] text-[#0F172A]'
                  }`}
                >
                  <p className={`text-xs font-semibold ${featured ? 'text-orange-300' : 'text-[#EA580C]'}`}>
                    {formatINR(plan.priceMin)}–{formatINR(plan.priceMax)} / month range
                  </p>
                  <h3 className="mt-2 font-display text-2xl font-bold">{plan.name}</h3>
                  <p className={`mt-2 text-sm leading-relaxed ${featured ? 'text-slate-300' : 'text-slate-600'}`}>
                    {plan.tagline}
                  </p>

                  <div className="mt-6 flex items-baseline gap-1.5 border-b pb-6 border-current/15">
                    <span className="font-mono text-3xl font-bold tabular-nums">
                      {formatINR(plan.defaultMonthlyPrice)}
                    </span>
                    <span className={`text-sm ${featured ? 'text-slate-300' : 'text-slate-500'}`}>/ month</span>
                  </div>

                  <ul className="mt-6 flex-1 space-y-3 text-sm">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`mt-0.5 h-4 w-4 shrink-0 ${featured ? 'text-orange-400' : 'text-[#EA580C]'}`}
                          aria-hidden="true"
                        />
                        <span className={featured ? 'text-slate-200' : 'text-slate-700'}>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => (user?.role === 'customer' ? onOpenDashboard() : onOpenAuth('register'))}
                    className={`mt-8 w-full rounded-lg px-4 py-3 text-sm font-semibold transition-colors ${
                      featured
                        ? 'bg-[#EA580C] text-white hover:bg-[#C2410C]'
                        : 'bg-[#0F2342] text-white hover:bg-[#17325C]'
                    }`}
                  >
                    Request {plan.name}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Process Section */}
      <section id="process" className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-4">
            <p className="text-xs font-semibold text-[#EA580C]">How GharSathi Works</p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2342]">
              Every step logged with timestamp and owner
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              No informal phone follow-ups. Every booking moves through Pending, Confirmed, Partner Assigned, Accepted, In Progress, and Completed.
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-8">
            {[
              { num: '01.', title: 'Register your property', desc: 'Save multiple homes, rental flats, or vacant plots across Dibrugarh with address, size, and site notes.' },
              { num: '02.', title: 'Submit a service request', desc: 'Pick your preferred date and time slot. An invoice is generated transparently inside your dashboard.' },
              { num: '03.', title: 'Verified partner assigned', desc: 'Admin manually assigns an approved technician or inspector who accepts and shares before-and-after photos.' },
              { num: '04.', title: 'Report & manual payment', desc: 'Review the 10-point inspection report and settle via verified UPI reference or cash receipt.' },
            ].map((step) => (
              <div key={step.num} className="border-t border-slate-300 pt-4">
                <p className="font-mono text-xs font-semibold text-[#EA580C]">{step.num}</p>
                <h3 className="mt-2 font-display text-base font-bold text-[#0F2342]">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Partner Banner */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 overflow-hidden rounded-2xl border border-slate-200 bg-[#0F2342] text-white items-stretch">
          <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-300">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Partner Network — Dibrugarh
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold leading-tight text-balance">
              Skilled electrician, plumber, AC technician, or inspector?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Join GharSathi as a verified field partner. Receive steady residential assignments, upload job photos directly from your phone, and track payouts and commission records clearly.
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onOpenAuth('partner')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#EA580C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] transition-colors"
              >
                Register as Partner
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="lg:col-span-6 min-h-[240px]">
            <SafeImage
              src={WATCH_IMG}
              alt="Illuminated modern Assam residence at twilight under GharSathi property watch"
              className="h-full w-full object-cover"
              fallbackTitle="GharSathi Property Watch"
            />
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer id="contact" className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandMark />
            <p className="mt-1.5 text-xs text-slate-500">
              Your Property. Our Responsibility. · Dibrugarh, Assam, India
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[#0F2342]" aria-hidden="true" />
              +{catalog.whatsappNumber}
            </span>
            <WhatsAppLink
              phone={catalog.whatsappNumber}
              message="Hello GharSathi team, I need assistance with my property in Dibrugarh."
              label="Chat on WhatsApp"
            />
            <PWAInstallButton variant="light" />
          </div>
        </div>
        <div className="border-t border-slate-100 py-4 text-center text-xs text-slate-400">
          © {new Date().getFullYear()} GharSathi Property Care · Dibrugarh, Assam
        </div>
      </footer>

      {/* Service Detail Modal */}
      <Modal
        open={Boolean(detailService)}
        onClose={() => setDetailService(null)}
        title={detailService?.name || 'Service Details'}
      >
        {detailService && (
          <div className="space-y-4">
            {detailService.imageUrl && (
              <div className="aspect-[16/9] overflow-hidden rounded-xl border border-slate-200">
                <SafeImage src={detailService.imageUrl} alt={detailService.name} className="h-full w-full object-cover" />
              </div>
            )}
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="text-xs font-medium text-slate-500">
                {detailService.category} · {detailService.durationLabel}
              </span>
              <span className="font-mono text-lg font-bold text-[#0F2342] tabular-nums">
                {formatINR(detailService.basePrice)}{' '}
                <span className="font-sans text-xs font-normal text-slate-500">{detailService.priceUnit}</span>
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">{detailService.description}</p>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDetailService(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = detailService.id;
                  setDetailService(null);
                  onSelectServiceToBook(id);
                }}
                className="rounded-lg bg-[#EA580C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#C2410C]"
              >
                Book This Service
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
