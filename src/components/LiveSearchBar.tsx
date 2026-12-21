import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Search, UserCheck, Wrench, X } from 'lucide-react';
import type {
  LocationPreference,
  PublicProviderCard,
  SearchSuggestionResponse,
  ServiceRecord,
} from '../shared/types.ts';
import { apiFetch, formatINR } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const clean = query.trim();
  if (!clean) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(clean.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-orange-100 text-[#0F2342] font-semibold rounded-xs px-0.5">
        {text.slice(idx, idx + clean.length)}
      </mark>
      {text.slice(idx + clean.length)}
    </>
  );
}

interface LiveSearchBarProps {
  value: string;
  onChange: (val: string) => void;
  location: LocationPreference | null;
  onSubmitSearch: (query: string, response: SearchSuggestionResponse | null) => void;
  onSelectService?: (service: ServiceRecord) => void;
  onSelectProvider?: (provider: PublicProviderCard) => void;
  onClearSearch?: () => void;
  searching?: boolean;
  onSearchingChange?: (busy: boolean) => void;
}

/**
 * Debounced live search-as-you-type marketplace bar (300ms debounce, AbortController,
 * keyboard navigation, match highlighting, and submit support).
 */
export const LiveSearchBar: React.FC<LiveSearchBarProps> = ({
  value,
  onChange,
  location,
  onSubmitSearch,
  onSelectService,
  onSelectProvider,
  onClearSearch,
  searching = false,
  onSearchingChange,
}) => {
  const { t } = useI18n();
  const listId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [suggestions, setSuggestions] = useState<SearchSuggestionResponse | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [debouncing, setDebouncing] = useState(false);

  const runSearchRequest = async (rawQuery: string, notifyParent: boolean) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      setSuggestions(null);
      setActiveIndex(-1);
      onSearchingChange?.(false);
      if (notifyParent) {
        onClearSearch?.();
        onSubmitSearch('', null);
      }
      return;
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    onSearchingChange?.(true);
    try {
      const params = new URLSearchParams({ q: trimmed, limit: '16' });
      if (location?.cityId) params.set('cityId', String(location.cityId));
      if (location?.serviceAreaId) params.set('serviceAreaId', String(location.serviceAreaId));
      const data = await apiFetch<SearchSuggestionResponse>(`/api/search?${params.toString()}`, {
        signal: ctrl.signal,
      });
      setSuggestions(data);
      setActiveIndex(-1);
      if (notifyParent) {
        onSubmitSearch(trimmed, data);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        if (notifyParent) onSubmitSearch(trimmed, null);
      }
    } finally {
      if (!ctrl.signal.aborted) {
        onSearchingChange?.(false);
      }
    }
  };

  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      setSuggestions(null);
      setDropdownOpen(false);
      setDebouncing(false);
      return;
    }
    setDebouncing(true);
    const timer = setTimeout(() => {
      setDebouncing(false);
      void runSearchRequest(trimmed, false);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, location?.cityId, location?.serviceAreaId]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const serviceItems = suggestions?.services.slice(0, 6) ?? [];
  const providerItems = suggestions?.providers.slice(0, 3) ?? [];
  const combinedItems: Array<
    | { kind: 'service'; item: ServiceRecord }
    | { kind: 'provider'; item: PublicProviderCard }
  > = [
    ...serviceItems.map((item) => ({ kind: 'service' as const, item })),
    ...providerItems.map((item) => ({ kind: 'provider' as const, item })),
  ];

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setDropdownOpen(false);
    await runSearchRequest(value, true);
  };

  const handleClear = () => {
    abortRef.current?.abort();
    onChange('');
    setSuggestions(null);
    setDropdownOpen(false);
    setActiveIndex(-1);
    onSearchingChange?.(false);
    onClearSearch?.();
    onSubmitSearch('', null);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || combinedItems.length === 0) {
      if (e.key === 'Escape') setDropdownOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % combinedItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? combinedItems.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIndex(-1);
    } else if (e.key === 'Enter' && activeIndex >= 0 && combinedItems[activeIndex]) {
      e.preventDefault();
      const picked = combinedItems[activeIndex];
      setDropdownOpen(false);
      if (picked.kind === 'service') {
        if (onSelectService) onSelectService(picked.item);
        else {
          onChange(picked.item.name);
          onSubmitSearch(picked.item.name, suggestions);
        }
      } else if (onSelectProvider) {
        onSelectProvider(picked.item);
      }
    }
  };

  const showBusy = searching || debouncing;
  const showDropdown = dropdownOpen && value.trim().length > 0;

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <form
        onSubmit={handleSubmit}
        role="search"
        className="flex flex-1 min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs focus-within:border-[#0F2342] transition-colors"
      >
        <div className="relative flex flex-1 min-w-0 items-center">
          {showBusy ? (
            <Loader2 className="absolute left-3 h-4 w-4 text-[#EA580C] animate-spin pointer-events-none" aria-hidden="true" />
          ) : (
            <Search className="absolute left-3 h-4 w-4 text-slate-400 pointer-events-none" aria-hidden="true" />
          )}
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={listId}
            aria-autocomplete="list"
            autoComplete="off"
            aria-label={t('hero.searchPlaceholder')}
            value={value}
            onFocus={() => {
              if (value.trim()) setDropdownOpen(true);
            }}
            onKeyDown={handleKeyDown}
            onChange={(e) => {
              const next = e.target.value;
              onChange(next);
              setDropdownOpen(Boolean(next.trim()));
              if (!next.trim()) {
                onClearSearch?.();
              }
            }}
            placeholder={t('hero.searchPlaceholder')}
            className="w-full min-h-[44px] rounded-lg pl-9 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {value && (
            <button
              type="button"
              onClick={handleClear}
              className="absolute right-0.5 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={searching}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#EA580C] px-4 sm:px-5 min-h-[44px] text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          style={{ backgroundColor: 'var(--gb-accent, #EA580C)' }}
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{searching ? 'Searching…' : t('hero.searchBtn')}</span>
        </button>
      </form>

      {showDropdown && (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden animate-panel-enter"
        >
          {showBusy && !suggestions ? (
            <div className="px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#EA580C]" aria-hidden="true" />
              Searching services & verified providers…
            </div>
          ) : combinedItems.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-500 flex items-center justify-between gap-2">
              <span>No instant matches for &ldquo;{value.trim()}&rdquo;. Press Enter to search all.</span>
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {serviceItems.length > 0 && (
                <div>
                  <p className="px-3.5 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Services
                  </p>
                  {serviceItems.map((svc, idx) => {
                    const active = activeIndex === idx;
                    const price = svc.cityPrice ?? svc.basePrice;
                    return (
                      <button
                        key={`svc-${svc.id}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setDropdownOpen(false);
                          if (onSelectService) onSelectService(svc);
                          else {
                            onChange(svc.name);
                            onSubmitSearch(svc.name, suggestions);
                          }
                        }}
                        className={`w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                          active ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Wrench className="h-4 w-4 text-[#EA580C] shrink-0" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#0F2342] truncate">
                              <HighlightMatch text={svc.name} query={value} />
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">{svc.summary}</p>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#0F2342] tabular-nums shrink-0">
                          {svc.pricingType === 'quotation' && price === 0 ? 'On inspection' : formatINR(price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {providerItems.length > 0 && (
                <div>
                  <p className="px-3.5 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Verified Providers
                  </p>
                  {providerItems.map((pro, pIdx) => {
                    const idx = serviceItems.length + pIdx;
                    const active = activeIndex === idx;
                    return (
                      <button
                        key={`pro-${pro.id}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setDropdownOpen(false);
                          if (onSelectProvider) onSelectProvider(pro);
                          else onSubmitSearch(pro.fullName, suggestions);
                        }}
                        className={`w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                          active ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#0F2342] truncate">
                              <HighlightMatch text={pro.fullName} query={value} />
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {pro.primarySkill} · {pro.cityName}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#EA580C] shrink-0">Profile →</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Reusable 300ms debounced search input for customer/provider/admin operational views.
 */
export const LiveDebouncedSearchInput: React.FC<{
  value: string;
  onChange: (val: string) => void;
  onDebouncedChange?: (val: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  loading?: boolean;
  delayMs?: number;
  className?: string;
}> = ({
  value,
  onChange,
  onDebouncedChange,
  placeholder = 'Search…',
  ariaLabel = 'Search records',
  loading = false,
  delayMs = 300,
  className = '',
}) => {
  const [debouncing, setDebouncing] = useState(false);

  useEffect(() => {
    if (!onDebouncedChange) return;
    setDebouncing(true);
    const t = setTimeout(() => {
      setDebouncing(false);
      onDebouncedChange(value.trim());
    }, delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs, onDebouncedChange]);

  const busy = loading || debouncing;

  return (
    <div className={`relative flex items-center ${className}`}>
      {busy ? (
        <Loader2 className="absolute left-3 h-4 w-4 text-[#EA580C] animate-spin pointer-events-none" aria-hidden="true" />
      ) : (
        <Search className="absolute left-3 h-4 w-4 text-slate-400 pointer-events-none" aria-hidden="true" />
      )}
      <input
        type="search"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-9 py-2 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/12 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            onDebouncedChange?.('');
          }}
          aria-label="Clear search"
          className="absolute right-1 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
