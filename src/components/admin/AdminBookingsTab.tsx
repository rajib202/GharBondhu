import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Lock,
  Search,
  UserPlus,
} from 'lucide-react';
import {
  BOOKING_STATUS_FLOW,
  type BookingRecord,
  type BookingStatus,
  type CityRecord,
  type ProviderEarningRecord,
  type SafeUser,
  type ServiceRecord,
} from '../../shared/types.ts';
import { formatDateShort, formatINR } from '../../lib/api.ts';
import { EmptyState, StatusLabel } from '../ui/Primitives.tsx';
import { AdminBookingDetailModal } from './AdminBookingDetailModal.tsx';

type SortField = 'createdAt' | 'preferredDate' | 'quotedAmount' | 'status';

export const AdminBookingsTab: React.FC<{
  bookings: BookingRecord[];
  cities: CityRecord[];
  services: ServiceRecord[];
  partners: SafeUser[];
  earnings: ProviderEarningRecord[];
  isSuperAdmin: boolean;
  onOpenAssign: (booking: BookingRecord) => void;
  onChangeStatus: (bookingId: number, status: BookingStatus) => void;
  onRefresh: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({
  bookings,
  cities,
  services,
  partners,
  earnings,
  isSuperAdmin,
  onOpenAssign,
  onChangeStatus,
  onRefresh,
  onNotify,
  onError,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [cityFilter, setCityFilter] = useState<string>('All');
  const [areaFilter, setAreaFilter] = useState<string>('All');
  const [serviceFilter, setServiceFilter] = useState<string>('All');
  const [providerFilter, setProviderFilter] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [detailBookingId, setDetailBookingId] = useState<number | null>(null);

  const areaOptions = useMemo(() => {
    const selectedCity = cities.find((c) => String(c.id) === cityFilter);
    if (selectedCity) return selectedCity.areas;
    return cities.flatMap((c) => c.areas);
  }, [cities, cityFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = bookings.filter((b) => {
      if (statusFilter !== 'All' && b.status !== statusFilter) return false;
      if (cityFilter !== 'All' && String(b.cityId) !== cityFilter) return false;
      if (areaFilter !== 'All' && String(b.serviceAreaId) !== areaFilter) return false;
      if (serviceFilter !== 'All' && String(b.serviceId) !== serviceFilter) return false;
      if (providerFilter === 'Unassigned' && b.assignedPartnerId !== null) return false;
      if (providerFilter !== 'All' && providerFilter !== 'Unassigned' && String(b.assignedPartnerId) !== providerFilter) return false;
      if (dateFrom && b.preferredDate < dateFrom) return false;
      if (dateTo && b.preferredDate > dateTo) return false;
      if (q) {
        const hay = `${b.bookingCode} ${b.customerName} ${b.customerPhone} ${b.assignedPartnerName || ''} ${b.serviceName} ${b.propertyLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'quotedAmount') cmp = a.quotedAmount - b.quotedAmount;
      else if (sortField === 'preferredDate') cmp = a.preferredDate.localeCompare(b.preferredDate);
      else if (sortField === 'status') cmp = a.status.localeCompare(b.status);
      else cmp = a.createdAt.localeCompare(b.createdAt);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [bookings, search, statusFilter, cityFilter, areaFilter, serviceFilter, providerFilter, dateFrom, dateTo, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const summary = useMemo(() => {
    const activeCount = filtered.filter((b) => !['Completed', 'Cancelled', 'Rejected'].includes(b.status)).length;
    const completed = filtered.filter((b) => b.status === 'Completed');
    const completedValue = completed.reduce((s, b) => s + b.quotedAmount, 0);
    return { total: filtered.length, activeCount, completedCount: completed.length, completedValue };
  }, [filtered]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('All');
    setCityFilter('All');
    setAreaFilter('All');
    setServiceFilter('All');
    setProviderFilter('All');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Filtered Bookings</p>
          <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">{summary.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active / In-Flight</p>
          <p className="mt-1 font-display text-xl font-bold text-[#EA580C] tabular-nums">{summary.activeCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Completed Jobs</p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-700 tabular-nums">{summary.completedCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Completed Value</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#0F2342] tabular-nums">{formatINR(summary.completedValue)}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search Booking ID, customer, phone, provider..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="md:col-span-2 rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="All">All Statuses</option>
            {BOOKING_STATUS_FLOW.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            value={cityFilter}
            onChange={(e) => { setCityFilter(e.target.value); setAreaFilter('All'); setPage(1); }}
            className="md:col-span-2 rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="All">All Cities</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select
            value={areaFilter}
            onChange={(e) => { setAreaFilter(e.target.value); setPage(1); }}
            className="md:col-span-2 rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="All">All Areas</option>
            {areaOptions.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select
            value={serviceFilter}
            onChange={(e) => { setServiceFilter(e.target.value); setPage(1); }}
            className="md:col-span-2 rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="All">All Services</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select
            value={providerFilter}
            onChange={(e) => { setProviderFilter(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          >
            <option value="All">All Providers</option>
            <option value="Unassigned">Unassigned only</option>
            {partners.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
          </select>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">From:</span>
            <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 px-2 py-1" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">To:</span>
            <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 px-2 py-1" />
          </div>
          <button type="button" onClick={resetFilters} className="ml-auto text-xs font-semibold text-[#EA580C] hover:underline">
            Clear Filters
          </button>
        </div>
      </div>

      {/* SaaS Data Table */}
      {pageRows.length === 0 ? (
        <EmptyState title="No bookings match your filters" description="Adjust search terms, date window, or status filters." />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">
                  <button type="button" onClick={() => toggleSort('preferredDate')} className="inline-flex items-center gap-1 hover:text-[#0F2342]">
                    Booking / Schedule <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-semibold">Customer &amp; Property</th>
                <th className="px-4 py-3 font-semibold">Service</th>
                <th className="px-4 py-3 font-semibold">
                  <button type="button" onClick={() => toggleSort('quotedAmount')} className="inline-flex items-center gap-1 hover:text-[#0F2342]">
                    Amount <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-semibold">Provider</th>
                <th className="px-4 py-3 font-semibold">
                  <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 hover:text-[#0F2342]">
                    Status <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((b) => {
                const isCompleted = b.status === 'Completed';
                return (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetailBookingId(b.id)}
                        className="font-mono font-bold text-[#0F2342] hover:text-[#EA580C] hover:underline"
                      >
                        {b.bookingCode}
                      </button>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {formatDateShort(b.preferredDate)} · {b.preferredSlot}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F2342]">{b.customerName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{b.customerPhone}</div>
                      <div className="text-[11px] text-slate-500">
                        {b.propertyLabel} · {b.serviceAreaName || b.propertyLocality}
                        {b.cityName ? `, ${b.cityName}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{b.serviceName}</div>
                      <div className="text-[11px] text-slate-400">{b.serviceCategory}</div>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#0F2342] tabular-nums whitespace-nowrap">
                      {b.pricingType === 'quotation' && b.quotedAmount === 0 ? 'On Quote' : formatINR(b.quotedAmount)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {b.assignedPartnerName || <span className="text-amber-700 font-medium">Unassigned</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <StatusLabel status={b.status} />
                        {isCompleted && <Lock className="h-3 w-3 text-slate-400" aria-label="Locked" />}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(b.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-[#0F2342] hover:bg-slate-100"
                        >
                          <Eye className="h-3 w-3" /> Details
                        </button>
                        {!isCompleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenAssign(b)}
                              className="inline-flex items-center gap-1 rounded bg-[#0F2342] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#17325C]"
                            >
                              <UserPlus className="h-3 w-3" /> Assign
                            </button>
                            <select
                              value={b.status}
                              onChange={(e) => onChangeStatus(b.id, e.target.value as BookingStatus)}
                              className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                              aria-label="Update status"
                            >
                              {BOOKING_STATUS_FLOW.filter((s) => s !== 'Completed' || Boolean(b.beforePhotoUrl && b.afterPhotoUrl)).map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length} booking(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="font-mono">Page {safePage} / {totalPages}</span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminBookingDetailModal
        bookingId={detailBookingId}
        initialBooking={bookings.find((b) => b.id === detailBookingId) || null}
        earnings={earnings}
        isSuperAdmin={isSuperAdmin}
        onClose={() => setDetailBookingId(null)}
        onRefresh={onRefresh}
        onNotify={onNotify}
        onError={onError}
      />
    </div>
  );
};
