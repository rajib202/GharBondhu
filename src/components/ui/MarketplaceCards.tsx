import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronRight,
  Clock,
  ClipboardCheck,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
  Wrench,
} from 'lucide-react';
import type {
  LocationPreference,
  MarketplaceCategory,
  PublicProviderCard,
  ServiceRecord,
} from '../../shared/types.ts';
import { formatINR } from '../../lib/api.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { Button } from './DesignSystem.tsx';
import { Modal, SafeImage } from './Primitives.tsx';

export function isProviderNearbyLocation(
  provider: PublicProviderCard,
  location: LocationPreference | null
): boolean {
  if (!location?.cityId || provider.cityId !== location.cityId) return false;
  if (location.serviceAreaName && provider.approvedAreaNames.length > 0) {
    return provider.approvedAreaNames.some(
      (a) => a.toLowerCase() === location.serviceAreaName?.toLowerCase()
    );
  }
  return true;
}

export const PricingLabel: React.FC<{
  pricingType: ServiceRecord['pricingType'];
  price: number;
  priceUnit?: string;
  compact?: boolean;
  className?: string;
}> = ({ pricingType, price, priceUnit, compact = false, className = '' }) => {
  const { t } = useI18n();

  if (pricingType === 'quotation' && price === 0) {
    return (
      <div className={`min-w-0 ${className}`}>
        <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">
          {t('pricing.quotation')}
        </span>
        <span className="font-mono text-[12px] sm:text-sm font-bold text-[#0F2342] tabular-nums leading-snug block truncate">
          {t('pricing.onInspection')}
        </span>
      </div>
    );
  }

  const label =
    pricingType === 'minimum'
      ? t('pricing.startingFrom')
      : pricingType === 'quotation'
        ? t('pricing.quotation')
        : t('pricing.fixedRate');

  return (
    <div className={`min-w-0 ${className}`}>
      <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight truncate">
        {label}
      </span>
      <span className="font-mono text-[13px] sm:text-base font-bold text-[#0F2342] tabular-nums leading-snug block truncate">
        {formatINR(price)}
        {!compact && priceUnit ? (
          <span className="font-sans text-[11px] font-normal text-slate-500"> · {priceUnit}</span>
        ) : null}
      </span>
    </div>
  );
};

const CATEGORY_META: Record<
  MarketplaceCategory,
  {
    icon: React.ComponentType<{ className?: string }>;
    titleKey: 'cat.homeMaintenanceTitle' | 'cat.homeCleaningTitle' | 'cat.propertyCareTitle' | 'cat.otherServicesTitle';
    descKey: 'cat.homeMaintenanceDesc' | 'cat.homeCleaningDesc' | 'cat.propertyCareDesc' | 'cat.otherServicesDesc';
  }
> = {
  'HOME MAINTENANCE': {
    icon: Wrench,
    titleKey: 'cat.homeMaintenanceTitle',
    descKey: 'cat.homeMaintenanceDesc',
  },
  'HOME CLEANING': {
    icon: Sparkles,
    titleKey: 'cat.homeCleaningTitle',
    descKey: 'cat.homeCleaningDesc',
  },
  'PROPERTY MANAGEMENT': {
    icon: Building2,
    titleKey: 'cat.propertyCareTitle',
    descKey: 'cat.propertyCareDesc',
  },
  'OTHER SERVICES': {
    icon: ClipboardCheck,
    titleKey: 'cat.otherServicesTitle',
    descKey: 'cat.otherServicesDesc',
  },
};

export const CategoryTileCard: React.FC<{
  category: MarketplaceCategory;
  count: number;
  active: boolean;
  onClick: () => void;
}> = ({ category, count, active, onClick }) => {
  const { t } = useI18n();
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group flex flex-col items-center sm:items-stretch justify-start h-full min-h-[44px] w-full min-w-0 rounded-xl border px-1 py-2.5 sm:p-5 text-center sm:text-left transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2342]/25 ${
        active
          ? 'border-[#0F2342] bg-[#0F2342] text-white shadow-sm'
          : 'border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,35,66,0.03)] hover:border-[#0F2342]/30 hover:-translate-y-0.5'
      }`}
      style={
        active
          ? { backgroundColor: 'var(--gb-primary, #0F2342)', borderColor: 'var(--gb-primary, #0F2342)' }
          : undefined
      }
    >
      <div className="flex items-center justify-center sm:justify-between gap-2 w-full">
        <div
          className={`h-11 w-11 sm:h-10 sm:w-10 rounded-xl sm:rounded-lg flex items-center justify-center shrink-0 transition-colors ${
            active ? 'bg-white/15' : 'gb-theme-accent-soft bg-[#FFF7ED] group-hover:bg-[#FFEDD5]'
          }`}
          style={{ color: active ? '#FFFFFF' : 'var(--gb-accent, #EA580C)' }}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <span
          className={`hidden sm:inline text-xs font-medium tabular-nums whitespace-nowrap ${
            active ? 'text-white/85 font-semibold' : 'text-slate-500'
          }`}
        >
          {count} {t('cat.servicesCount')}
        </span>
      </div>
      <p
        className={`mt-1.5 sm:mt-3.5 font-display text-[11px] sm:text-base font-semibold sm:font-bold leading-tight sm:leading-snug line-clamp-2 w-full break-words ${
          active ? 'text-white' : 'text-[#0F2342]'
        }`}
        style={active ? undefined : { color: 'var(--gb-primary, #0F2342)' }}
      >
        {t(meta.titleKey)}
      </p>
      <p
        className={`hidden sm:block mt-1 text-xs leading-relaxed ${
          active ? 'text-white/80' : 'text-slate-500'
        }`}
      >
        {t(meta.descKey)}
      </p>
    </button>
  );
};

/**
 * Reusable horizontal category carousel:
 * - 360–399px: 3 complete cards + ~30% preview of the 4th card
 * - 400–639px (5+ items): 4 complete cards + ~30% preview of the 5th card
 * - 400–639px (<=4 items): evenly fills row with zero dead preview space
 * - sm+ (640px+): adapts to clean grid (<=4) or draggable carousel (5+)
 * Supports touch swipe and desktop mouse drag with hidden scrollbars and no autoplay.
 */
export const CategoryCarousel: React.FC<{
  categories: MarketplaceCategory[];
  getCount: (category: MarketplaceCategory) => number;
  selectedCategory: string;
  onSelect: (category: MarketplaceCategory) => void;
}> = ({ categories, getCount, selectedCategory, onSelect }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    isDown: boolean;
    startX: number;
    scrollLeft: number;
    moved: boolean;
  }>({ isDown: false, startX: 0, scrollLeft: 0, moved: false });
  const [dragging, setDragging] = useState(false);

  const hasFivePlus = categories.length >= 5;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = trackRef.current;
    if (!el) return;
    dragStateRef.current = {
      isDown: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.isDown || e.pointerType !== 'mouse') return;
    const el = trackRef.current;
    if (!el) return;
    const dx = e.clientX - state.startX;
    if (Math.abs(dx) > 6) {
      state.moved = true;
      if (!dragging) setDragging(true);
      el.scrollLeft = state.scrollLeft - dx;
    }
  };

  const endDrag = () => {
    dragStateRef.current.isDown = false;
    if (dragging) {
      setDragging(false);
    }
    // Keep `moved` true just long enough for the click handler on this frame to ignore accidental click
    window.setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 0);
  };

  const itemModifier = hasFivePlus ? 'gb-cat-carousel-item--multi' : 'gb-cat-carousel-item--fit';

  return (
    <div
      ref={trackRef}
      role="region"
      aria-label="Service categories"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
      onPointerCancel={endDrag}
      className={`flex flex-nowrap overflow-x-auto snap-x snap-mandatory touch-pan-x overscroll-x-contain gb-no-scrollbar gap-2 -mx-4 px-4 scroll-px-4 pb-1 select-none ${
        hasFivePlus
          ? 'sm:gap-4 sm:mx-0 sm:px-0 sm:scroll-px-0 sm:cursor-grab'
          : 'sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-4 sm:mx-0 sm:px-0 sm:pb-0 sm:overflow-visible'
      } ${dragging ? 'cursor-grabbing snap-none' : ''}`}
    >
      {categories.map((cat) => {
        const active = selectedCategory === cat;
        return (
          <div
            key={cat}
            className={`gb-cat-carousel-item ${itemModifier} snap-start ${
              hasFivePlus ? '' : 'sm:flex-auto'
            }`}
          >
            <CategoryTileCard
              category={cat}
              count={getCount(cat)}
              active={active}
              onClick={() => {
                if (dragStateRef.current.moved) return;
                onSelect(cat);
              }}
            />
          </div>
        );
      })}
    </div>
  );
};

export const ServiceMarketplaceCard: React.FC<{
  service: ServiceRecord;
  onBook: (service: ServiceRecord) => void;
  onRequestArea: (service: ServiceRecord) => void;
  onInspect?: (service: ServiceRecord) => void;
}> = ({ service, onBook, onRequestArea, onInspect }) => {
  const { t, formatPricingShort } = useI18n();
  const price = service.cityPrice ?? service.basePrice;
  const unavailable = service.isAvailableInCity === false;

  const handleOpen = () => {
    if (onInspect) {
      onInspect(service);
    } else if (unavailable) {
      onRequestArea(service);
    } else {
      onBook(service);
    }
  };

  return (
    <article className="min-w-0 h-full">
      <button
        type="button"
        onClick={handleOpen}
        aria-label={`${service.name} — ${unavailable ? t('services.requestArea') : t('services.viewDetails')}`}
        className="group flex flex-col h-full w-full min-w-0 rounded-xl border border-slate-200/90 bg-white overflow-hidden text-left shadow-[0_1px_2px_rgba(15,35,66,0.04)] transition-all duration-150 hover:border-[#0F2342]/25 hover:shadow-[0_4px_12px_rgba(15,35,66,0.07)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2342]/25"
      >
        <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full max-h-[124px] sm:max-h-none bg-slate-100 overflow-hidden shrink-0">
          <SafeImage
            src={service.imageUrl}
            alt={service.name}
            fallbackTitle={service.name}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        </div>

        <div className="flex flex-col flex-1 w-full min-w-0 px-2.5 sm:px-3.5 pt-2 sm:pt-3 pb-2.5 sm:pb-3.5">
          <h3
            className="font-display text-[13px] sm:text-[15px] font-bold text-[#0F2342] line-clamp-2 sm:line-clamp-1 leading-snug min-h-[2.3em] sm:min-h-[1.35em]"
            style={{ color: 'var(--gb-primary, #0F2342)' }}
          >
            {service.name}
          </h3>

          <p className="hidden sm:line-clamp-2 mt-1 text-xs text-slate-600 leading-relaxed min-h-[2.25rem]">
            {service.summary}
          </p>

          <p className="hidden sm:block mt-1 text-[11px] font-medium text-slate-500 truncate">
            {formatPricingShort(service.pricingType)} · {service.durationLabel}
          </p>

          <div className="mt-auto pt-2 sm:pt-2.5 border-t border-slate-100/90 flex items-end justify-between gap-1.5 w-full min-w-0">
            <div className="min-w-0 flex-1">
              <PricingLabel pricingType={service.pricingType} price={price} compact />
              {unavailable && (
                <span
                  className="block mt-0.5 text-[10px] sm:text-[11px] font-semibold text-[#EA580C] truncate"
                  style={{ color: 'var(--gb-accent, #EA580C)' }}
                >
                  {t('services.requestArea')}
                </span>
              )}
            </div>
            <span
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-slate-50 border border-slate-200/70 inline-flex items-center justify-center shrink-0 text-slate-500 transition-all duration-150 group-hover:bg-[#0F2342] group-hover:border-[#0F2342] group-hover:text-white group-hover:translate-x-0.5"
              aria-hidden="true"
            >
              <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
        </div>
      </button>
    </article>
  );
};

export const ProviderMarketplaceCard: React.FC<{
  provider: PublicProviderCard;
  location: LocationPreference | null;
  onViewProfile: (providerId: number) => void;
  onBookProvider: (provider: PublicProviderCard) => void;
}> = ({ provider, location, onViewProfile, onBookProvider }) => {
  const { t } = useI18n();
  const nearby = isProviderNearbyLocation(provider, location);

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col gap-3 transition-colors duration-150 hover:border-slate-300">
      <div className="flex items-start gap-3">
        <div className="h-14 w-14 rounded-xl overflow-hidden shrink-0 bg-slate-100">
          <SafeImage
            src={provider.profilePhotoUrl}
            alt={provider.fullName}
            fallbackTitle={provider.fullName[0]}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[#0F2342] truncate">
              {provider.fullName}
            </h3>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 shrink-0 tabular-nums">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
              {provider.ratingCount > 0
                ? `${provider.ratingAvg.toFixed(1)} (${provider.ratingCount})`
                : t('providers.newProvider')}
            </span>
          </div>
          <p className="text-xs font-medium text-[#EA580C] truncate">{provider.primarySkill}</p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums flex flex-wrap items-center gap-1.5">
            {nearby && location ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                {t('providers.nearbyLabel')}
              </span>
            ) : null}
            {nearby && location ? <span aria-hidden="true">·</span> : null}
            <span>{provider.cityName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {provider.experienceYears} {t('providers.yrsExp')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {provider.completedJobs} {t('providers.jobsDone')}
            </span>
          </p>
        </div>
      </div>

      {provider.bio && (
        <p className="hidden sm:line-clamp-2 text-xs text-slate-600 leading-relaxed">
          {provider.bio}
        </p>
      )}

      <p className="text-xs text-slate-500 truncate">
        <span className="font-medium text-slate-700">{t('providers.approvedAreas')}</span>{' '}
        {provider.approvedAreaNames.slice(0, 3).join(', ') || provider.cityName}
      </p>

      <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onViewProfile(provider.id)}
          className="min-h-[40px] px-1 text-xs font-semibold text-[#0F2342] hover:text-[#EA580C] transition-colors whitespace-nowrap"
        >
          {t('providers.viewProfile')}
        </button>
        <Button
          type="button"
          variant="navy"
          size="sm"
          className="min-h-[40px]"
          onClick={() => onBookProvider(provider)}
        >
          {t('providers.bookProvider')}
        </Button>
      </div>
    </article>
  );
};

export const ServiceDetailModal: React.FC<{
  service: ServiceRecord | null;
  providers: PublicProviderCard[];
  location: LocationPreference | null;
  onClose: () => void;
  onBook: (serviceId: number, providerId?: number) => void;
  onRequestArea: (serviceName: string) => void;
  onViewProvider: (providerId: number) => void;
}> = ({
  service,
  providers,
  location,
  onClose,
  onBook,
  onRequestArea,
  onViewProvider,
}) => {
  const { t, formatPricingShort } = useI18n();
  const [selectedProviderId, setSelectedProviderId] = useState<number | null>(null);

  useEffect(() => {
    setSelectedProviderId(null);
  }, [service?.id]);

  if (!service) return null;

  const price = service.cityPrice ?? service.basePrice;
  const unavailable = service.isAvailableInCity === false;
  const matchingPros = providers.filter((p) => p.serviceIds.includes(service.id)).slice(0, 6);
  const selectedPro = selectedProviderId
    ? matchingPros.find((p) => p.id === selectedProviderId) || null
    : null;

  const pricingTypeHeading =
    service.pricingType === 'fixed'
      ? t('pricing.fixed')
      : service.pricingType === 'minimum'
        ? t('pricing.minimum')
        : t('pricing.quotation');

  const policyText =
    service.pricingType === 'fixed'
      ? t('pricing.partsSeparateNote')
      : service.pricingType === 'minimum'
        ? t('pricing.minimumNote')
        : t('pricing.quotationNote');

  const includedLine =
    service.pricingType === 'fixed'
      ? 'Fixed service labour agreed before booking'
      : service.pricingType === 'minimum'
        ? 'Basic inspection & initial visit covered'
        : 'On-site inspection before final quote';

  const extraLine =
    service.pricingType === 'fixed'
      ? 'Replacement parts & materials quoted separately for approval'
      : service.pricingType === 'minimum'
        ? 'Extra labour & parts require an approved itemized estimate'
        : 'Final price shared after inspection; no charge without approval';

  const fixedBottomBar = (
    <div className="grid grid-cols-2 items-center gap-3 px-4 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="min-w-0">
        <PricingLabel pricingType={service.pricingType} price={price} compact />
        {selectedPro && !unavailable && (
          <p className="mt-0.5 text-[10px] sm:text-[11px] font-medium text-emerald-700 truncate">
            With {selectedPro.fullName.split(' ')[0]}
          </p>
        )}
      </div>

      {unavailable ? (
        <Button
          type="button"
          variant="primary"
          className="min-h-[48px] w-full rounded-xl text-sm font-semibold"
          style={{ backgroundColor: 'var(--gb-accent, #EA580C)' }}
          onClick={() => {
            onClose();
            onRequestArea(service.name);
          }}
        >
          {t('services.requestArea')}
        </Button>
      ) : (
        <Button
          type="button"
          variant="primary"
          className="min-h-[48px] w-full rounded-xl text-sm font-semibold"
          style={{ backgroundColor: 'var(--gb-accent, #EA580C)' }}
          onClick={() => {
            onClose();
            onBook(service.id, selectedPro?.id);
          }}
        >
          {t('services.book')}
        </Button>
      )}
    </div>
  );

  return (
    <Modal
      open={Boolean(service)}
      onClose={onClose}
      title={service.name}
      maxWidth="max-w-2xl"
      fixedHeightClass="h-[88dvh] max-h-[820px] sm:h-[min(86dvh,740px)]"
      bodyClassName="px-4 sm:px-6 pt-4 sm:pt-5 pb-6"
      footer={fixedBottomBar}
    >
      <div className="space-y-4 sm:space-y-5">
        {/* A. Service Image — reserved aspect ratio, zero layout jump */}
        <div className="relative aspect-[16/9] w-full shrink-0 rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
          <SafeImage
            src={service.imageUrl}
            alt={service.name}
            fallbackTitle={service.name}
            loading="eager"
            fillContainer
          />
        </div>

        {/* B. Three Features in ONE horizontal row */}
        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200/90 bg-[#F8FAFC] px-2 py-2.5 text-center min-w-0">
            <Clock className="h-4 w-4 text-[#0F2342] shrink-0" aria-hidden="true" />
            <span className="mt-1 text-[11px] sm:text-xs font-semibold text-[#0F2342] leading-tight truncate w-full">
              {service.durationLabel}
            </span>
          </div>
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200/90 bg-[#F8FAFC] px-2 py-2.5 text-center min-w-0">
            <Tag className="h-4 w-4 text-[#EA580C] shrink-0" aria-hidden="true" />
            <span className="mt-1 text-[11px] sm:text-xs font-semibold text-[#0F2342] leading-tight truncate w-full">
              {formatPricingShort(service.pricingType)}
            </span>
          </div>
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200/90 bg-[#F8FAFC] px-2 py-2.5 text-center min-w-0">
            <MapPin className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="mt-1 text-[11px] sm:text-xs font-semibold text-[#0F2342] leading-tight truncate w-full">
              {location?.cityName || 'Assam'}
            </span>
          </div>
        </div>

        {/* C. Short Description */}
        <p className="text-sm text-slate-600 leading-relaxed">
          {service.description || service.summary}
        </p>

        {/* D. Transparent Pricing Box */}
        <section
          aria-label={t('services.pricingTransparencyTitle')}
          className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 sm:p-4 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 pb-2.5">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F2342]">
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                {t('services.pricingTransparencyTitle')}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">{pricingTypeHeading}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono text-sm sm:text-base font-bold text-[#0F2342] tabular-nums">
                {service.pricingType === 'quotation' && price === 0
                  ? t('pricing.onInspection')
                  : formatINR(price)}
              </p>
              {!(service.pricingType === 'quotation' && price === 0) && service.priceUnit ? (
                <p className="text-[10px] sm:text-[11px] text-slate-500">{service.priceUnit}</p>
              ) : null}
            </div>
          </div>

          <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
            <li className="flex items-start gap-2">
              <Check className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{includedLine}</span>
            </li>
            <li className="flex items-start gap-2">
              <Tag className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{extraLine}</span>
            </li>
          </ul>

          <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-200/60">
            {policyText}
          </p>
        </section>

        {/* E. Verified Pros */}
        <section aria-label={t('services.verifiedProsOffering')} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#0F2342]">
              {t('services.verifiedProsOffering')} {location?.cityName || 'Assam'}
            </p>
            {selectedPro && (
              <button
                type="button"
                onClick={() => setSelectedProviderId(null)}
                className="text-[11px] font-semibold text-[#EA580C] hover:underline"
              >
                Clear choice
              </button>
            )}
          </div>

          {matchingPros.length === 0 ? (
            <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-200 px-3.5 py-3">
              {t('services.noProsForService')}
            </p>
          ) : (
            <div className="space-y-2">
              {matchingPros.map((pro) => {
                const isSelected = selectedProviderId === pro.id;
                return (
                  <div
                    key={pro.id}
                    className={`rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-[#0F2342] bg-[#F8FAFC]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5 px-3 py-2.5">
                      <button
                        type="button"
                        disabled={unavailable}
                        onClick={() => setSelectedProviderId(isSelected ? null : pro.id)}
                        aria-pressed={isSelected}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2342]/25 rounded-lg"
                      >
                        <div className="relative h-10 w-10 rounded-lg overflow-hidden shrink-0 bg-slate-100">
                          <SafeImage
                            src={pro.profilePhotoUrl}
                            alt={pro.fullName}
                            fallbackTitle={pro.fullName[0]}
                            fillContainer
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-sm font-semibold text-[#0F2342] truncate">
                              {pro.fullName}
                            </p>
                            {isSelected && (
                              <span
                                className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#0F2342] text-white shrink-0"
                                aria-hidden="true"
                              >
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 tabular-nums truncate">
                            {pro.primarySkill}
                            <span aria-hidden="true"> · </span>
                            {pro.ratingCount > 0
                              ? `${pro.ratingAvg.toFixed(1)} ★ (${pro.ratingCount})`
                              : t('providers.newProvider')}
                            {pro.experienceYears > 0 ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                {pro.experienceYears} {t('providers.yrsExp')}
                              </>
                            ) : null}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onViewProvider(pro.id);
                        }}
                        className="min-h-[36px] px-2 text-[11px] sm:text-xs font-semibold text-[#0F2342] hover:text-[#EA580C] whitespace-nowrap shrink-0 transition-colors"
                      >
                        {t('providers.viewProfile')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
};

export const MarketplaceEmptyState: React.FC<{
  title: string;
  description: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  retryLabel?: string;
  onRetry?: () => void;
}> = ({ title, description, primaryLabel, onPrimary, retryLabel, onRetry }) => (
  <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 sm:p-8 text-center space-y-3">
    <p className="font-display text-base font-semibold text-[#0F2342]">{title}</p>
    <p className="text-sm text-slate-500 max-w-md mx-auto">{description}</p>
    {(onPrimary || onRetry) && (
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        {primaryLabel && onPrimary && (
          <Button type="button" variant="primary" size="sm" className="min-h-[44px]" onClick={onPrimary}>
            {primaryLabel}
          </Button>
        )}
        {retryLabel && onRetry && (
          <Button type="button" variant="secondary" size="sm" className="min-h-[44px]" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        )}
      </div>
    )}
  </div>
);
