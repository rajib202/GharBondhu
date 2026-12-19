import React, { useMemo, useState } from 'react';
import { ChevronRight, LocateFixed, MapPin, Search, CheckCircle2 } from 'lucide-react';
import type { CityRecord, LocationPreference } from '../shared/types.ts';
import { Modal } from './ui/Primitives.tsx';

export const LOCATION_STORAGE_KEY = 'gharbondhu_location_pref';

export function loadSavedLocation(cities: CityRecord[]): LocationPreference | null {
  try {
    const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocationPreference;
    const city = cities.find((c) => c.id === parsed.cityId);
    if (!city) return null;
    const area = parsed.serviceAreaId ? city.areas.find((a) => a.id === parsed.serviceAreaId) : null;
    return {
      country: city.country,
      stateId: city.stateId,
      stateName: city.stateName,
      cityId: city.id,
      cityName: city.name,
      serviceAreaId: area?.id ?? null,
      serviceAreaName: area?.name ?? null,
      pincode: parsed.pincode || area?.pincodes[0] || null,
    };
  } catch {
    return null;
  }
}

export function saveLocationPref(pref: LocationPreference | null) {
  try {
    if (!pref) localStorage.removeItem(LOCATION_STORAGE_KEY);
    else localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export const LocationSelectorModal: React.FC<{
  open: boolean;
  onClose: () => void;
  cities: CityRecord[];
  selected: LocationPreference | null;
  onSelect: (pref: LocationPreference) => void;
}> = ({ open, onClose, cities, selected, onSelect }) => {
  const [query, setQuery] = useState('');
  const [activeCityId, setActiveCityId] = useState<number | null>(selected?.cityId ?? null);
  const [geoStatus, setGeoStatus] = useState('');

  const filteredCities = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cities;
    return cities.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.stateName.toLowerCase().includes(q) ||
        c.areas.some((a) => a.name.toLowerCase().includes(q) || a.pincodes.some((p) => p.includes(q)))
    );
  }, [cities, query]);

  const activeCity = useMemo(
    () => cities.find((c) => c.id === activeCityId) || null,
    [cities, activeCityId]
  );

  const handleUseLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('Location detection is unavailable on this browser. Please choose your city below.');
      return;
    }
    setGeoStatus('Checking location permission...');
    navigator.geolocation.getCurrentPosition(
      () => {
        // Without a paid geocoding API, let user pick their exact Assam city safely.
        setGeoStatus('GPS ready — please confirm your city and service area below.');
      },
      () => {
        setGeoStatus('Location permission skipped. Select your city and neighborhood manually below.');
      },
      { timeout: 5000 }
    );
  };

  const pickCity = (city: CityRecord) => {
    setActiveCityId(city.id);
    if (city.areas.length === 0) {
      onSelect({
        country: city.country,
        stateId: city.stateId,
        stateName: city.stateName,
        cityId: city.id,
        cityName: city.name,
        serviceAreaId: null,
        serviceAreaName: null,
        pincode: null,
      });
      onClose();
    }
  };

  const pickArea = (city: CityRecord, areaId: number | null) => {
    const area = areaId ? city.areas.find((a) => a.id === areaId) : null;
    onSelect({
      country: city.country,
      stateId: city.stateId,
      stateName: city.stateName,
      cityId: city.id,
      cityName: city.name,
      serviceAreaId: area?.id ?? null,
      serviceAreaName: area?.name ?? null,
      pincode: area?.pincodes[0] ?? null,
    });
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Select Your City & Service Area" maxWidth="max-w-lg">
      <div className="space-y-4">
        <p className="text-xs text-slate-600">
          Choose your city and neighborhood so GharBondhu shows services, pricing, and verified local providers available near you.
        </p>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveCityId(null);
              }}
              placeholder="Search city, area, or 6-digit pincode..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
            />
          </div>
          <button
            type="button"
            onClick={handleUseLocation}
            title="Optional GPS helper"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-[#0F2342] hover:bg-slate-50 shrink-0"
          >
            <LocateFixed className="h-3.5 w-3.5 text-[#EA580C]" />
            Use GPS
          </button>
        </div>

        {geoStatus && <p className="text-xs text-slate-500">{geoStatus}</p>}

        {/* Breadcrumb */}
        <div className="flex flex-wrap items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <span>India</span>
          <ChevronRight className="h-3 w-3" />
          <span>Assam</span>
          {activeCity && (
            <>
              <ChevronRight className="h-3 w-3" />
              <button
                type="button"
                onClick={() => setActiveCityId(null)}
                className="text-[#EA580C] hover:underline"
              >
                {activeCity.name}
              </button>
            </>
          )}
        </div>

        {!activeCity ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {filteredCities.map((city) => {
              const isSelected = selected?.cityId === city.id;
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => pickCity(city)}
                  className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[#EA580C] bg-[#FFF7ED]'
                      : 'border-slate-200 bg-white hover:border-[#0F2342]/40 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-[#0F2342]">{city.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {city.areas.length} service areas
                      {city.activeProvidersCount ? ` · ${city.activeProvidersCount} pros` : ''}
                    </p>
                  </div>
                  {isSelected ? (
                    <CheckCircle2 className="h-4 w-4 text-[#EA580C] shrink-0" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                </button>
              );
            })}
            {filteredCities.length === 0 && (
              <p className="col-span-full py-6 text-center text-sm text-slate-500">
                No matching launch city found. Close this dialog to request GharBondhu in your area.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#0F2342]">
                Choose a neighborhood in {activeCity.name}
              </p>
              <button
                type="button"
                onClick={() => setActiveCityId(null)}
                className="text-xs font-semibold text-[#EA580C] hover:underline"
              >
                Change city
              </button>
            </div>
            <button
              type="button"
              onClick={() => pickArea(activeCity, null)}
              className="w-full flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-sm font-medium text-[#0F2342] hover:bg-slate-100"
            >
              <span>All areas in {activeCity.name}</span>
              <MapPin className="h-4 w-4 text-[#EA580C]" />
            </button>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
              {activeCity.areas.map((area) => {
                const isSelected = selected?.serviceAreaId === area.id;
                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() => pickArea(activeCity, area.id)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[#EA580C] bg-[#FFF7ED]'
                        : 'border-slate-200 bg-white hover:border-[#0F2342]/40'
                    }`}
                  >
                    <p className="text-sm font-medium text-[#0F2342]">{area.name}</p>
                    {area.pincodes.length > 0 && (
                      <p className="text-[11px] font-mono text-slate-500">PIN {area.pincodes.join(', ')}</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export const LocationTriggerButton: React.FC<{
  location: LocationPreference | null;
  onClick: () => void;
  tone?: 'light' | 'dark';
}> = ({ location, onClick, tone = 'light' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
      tone === 'dark'
        ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
        : 'border-slate-200 bg-slate-50 text-[#0F2342] hover:bg-slate-100'
    }`}
    aria-label="Select city and service area"
  >
    <MapPin className="h-3.5 w-3.5 text-[#EA580C] shrink-0" aria-hidden="true" />
    <span>
      {location
        ? `${location.cityName}${location.serviceAreaName ? ` · ${location.serviceAreaName}` : ''}`
        : 'Select City'}
    </span>
  </button>
);
