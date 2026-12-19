import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Search } from 'lucide-react';
import type { CityRecord, PartnerApprovalStatus, SafeUser } from '../../shared/types.ts';
import { EmptyState, Modal, StatusLabel } from '../ui/Primitives.tsx';
import { AdminProviderProfileModal } from './AdminProviderProfileModal.tsx';

export const AdminProvidersTab: React.FC<{
  partners: SafeUser[];
  cities: CityRecord[];
  isSuperAdmin: boolean;
  onApproval: (partnerId: number, status: PartnerApprovalStatus, commissionRate?: number, remarks?: string) => Promise<void>;
  onRefresh: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ partners, cities, isSuperAdmin, onApproval, onRefresh, onNotify, onError }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PartnerApprovalStatus>('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [availFilter, setAvailFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [profilePartnerId, setProfilePartnerId] = useState<number | null>(null);
  const [actionModal, setActionModal] = useState<{ partner: SafeUser; status: PartnerApprovalStatus } | null>(null);
  const [remarks, setRemarks] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partners.filter((p) => {
      const pp = p.partnerProfile;
      if (statusFilter !== 'all' && pp?.approvalStatus !== statusFilter) return false;
      if (cityFilter !== 'all' && String(pp?.cityId) !== cityFilter) return false;
      if (availFilter !== 'all' && pp?.availabilityStatus !== availFilter) return false;
      if (q) {
        const hay = `${p.fullName} ${p.email} ${p.phone} ${pp?.businessName || ''} ${pp?.primarySkill || ''} ${pp?.serviceArea || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [partners, search, statusFilter, cityFilter, availFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    await onApproval(actionModal.partner.id, actionModal.status, undefined, remarks);
    setActionModal(null);
    setRemarks('');
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Providers</p>
          <p className="mt-1 font-display text-xl font-bold text-[#0F2342]">{partners.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Approved</p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-700">
            {partners.filter((p) => p.partnerProfile?.approvalStatus === 'approved').length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Pending Approval</p>
          <p className="mt-1 font-display text-xl font-bold text-[#EA580C]">
            {partners.filter((p) => p.partnerProfile?.approvalStatus === 'pending').length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Available Now</p>
          <p className="mt-1 font-display text-xl font-bold text-[#0F2342]">
            {partners.filter((p) => p.partnerProfile?.approvalStatus === 'approved' && p.partnerProfile.availabilityStatus === 'available').length}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search name, trade name, phone, email, skill..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as 'all' | PartnerApprovalStatus); setPage(1); }} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
          <option value="all">All Approval States</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Suspended</option>
        </select>
        <div className="grid grid-cols-2 gap-2">
          <select value={cityFilter} onChange={(e) => { setCityFilter(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 px-2 py-2 text-xs">
            <option value="all">All Cities</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={availFilter} onChange={(e) => { setAvailFilter(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 px-2 py-2 text-xs">
            <option value="all">Any Avail.</option>
            <option value="available">Available</option>
            <option value="busy">Busy</option>
            <option value="offline">Offline</option>
          </select>
        </div>
      </div>

      {pageRows.length === 0 ? (
        <EmptyState title="No providers match these filters" description="Adjust your search or status filter." />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Provider / Skill</th>
                <th className="px-4 py-3 font-semibold">City &amp; Areas</th>
                <th className="px-4 py-3 font-semibold">Commission Split</th>
                <th className="px-4 py-3 font-semibold">Rating</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((p) => {
                const pp = p.partnerProfile;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setProfilePartnerId(p.id)}
                        className="font-semibold text-[#0F2342] hover:text-[#EA580C] hover:underline text-left"
                      >
                        {p.fullName}
                      </button>
                      {pp?.businessName && <div className="text-[11px] font-medium text-slate-700">{pp.businessName}</div>}
                      <div className="text-[11px] text-slate-500">{pp?.primarySkill} · {pp?.experienceYears} yrs · {p.phone}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F2342]">{pp?.cityName || 'Unassigned'}</div>
                      <div className="text-[11px] text-slate-500 max-w-xs truncate">
                        {pp?.serviceAreas?.map((a) => `${a.serviceAreaName}`).join(', ') || pp?.serviceArea || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {pp?.effectiveCommission ? (
                        <div>
                          <div className="font-mono font-semibold text-[#0F2342]">
                            {pp.effectiveCommission.providerPercent}% / {pp.effectiveCommission.platformPercent}%
                          </div>
                          <div className="text-[10px] text-slate-500">{pp.effectiveCommission.description}</div>
                        </div>
                      ) : (
                        <span className="text-slate-500">Rules-based</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#0F2342]">
                      {pp?.ratingAvg ? `★ ${pp.ratingAvg.toFixed(1)} (${pp.ratingCount || 0})` : 'New'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1 items-start">
                        <StatusLabel status={pp?.approvalStatus || 'pending'} />
                        <StatusLabel status={pp?.availabilityStatus || 'available'} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProfilePartnerId(p.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold text-[#0F2342] hover:bg-slate-100"
                        >
                          <Eye className="h-3 w-3" /> Profile
                        </button>
                        {pp?.approvalStatus !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => { setActionModal({ partner: p, status: 'approved' }); setRemarks(''); }}
                            className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                          >
                            Approve
                          </button>
                        )}
                        {pp?.approvalStatus !== 'suspended' && (
                          <button
                            type="button"
                            onClick={() => { setActionModal({ partner: p, status: 'suspended' }); setRemarks(''); }}
                            className="rounded border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Suspend
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length} provider(s)
            </span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => p - 1)} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 disabled:opacity-40">
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="font-mono">Page {safePage} / {totalPages}</span>
              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => p + 1)} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 disabled:opacity-40">
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminProviderProfileModal
        partnerId={profilePartnerId}
        isSuperAdmin={isSuperAdmin}
        onClose={() => setProfilePartnerId(null)}
        onRefresh={onRefresh}
        onNotify={onNotify}
        onError={onError}
      />

      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={`Update Provider — ${actionModal?.partner.fullName || ''}`}
      >
        <form onSubmit={handleConfirmAction} className="space-y-4">
          <p className="text-xs text-slate-600">
            Target status: <strong className="uppercase text-[#0F2342]">{actionModal?.status}</strong>
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks / Verification Notes</label>
            <textarea
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional audit remarks saved to provider approval history..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#0F2342] py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]">
            Confirm Update
          </button>
        </form>
      </Modal>
    </div>
  );
};
