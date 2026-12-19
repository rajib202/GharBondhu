import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  ClipboardCheck,
  FileText,
  HelpCircle,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Plus,
  Receipt,
  Repeat,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import {
  BOOKING_STATUS_FLOW,
  type AdminActivityLogRecord,
  type AdminOverviewStats,
  type BookingRecord,
  type BookingStatus,
  type CatalogResponse,
  type ComplaintRecord,
  type ComplaintStatus,
  type InspectionReportRecord,
  type InvoiceRecord,
  type PartnerApprovalStatus,
  type PartnerCommissionRecord,
  type PropertyRecord,
  type SafeUser,
  type ServiceRecord,
  type SubscriptionPlanRecord,
  type SubscriptionRecord,
  type SubscriptionStatus,
} from '../shared/types.ts';
import { apiFetch, formatDateShort, formatDateTimeShort, formatINR } from '../lib/api.ts';
import { CreateInspectionForm, InspectionReportCard } from './InspectionReportView.tsx';
import { BrandMark, DemoModeNotice, EmptyState, Modal, StatusLabel } from './ui/Primitives.tsx';

type AdminTab =
  | 'overview'
  | 'bookings'
  | 'partners'
  | 'customers'
  | 'properties'
  | 'services'
  | 'subscriptions'
  | 'inspections'
  | 'invoices'
  | 'commissions'
  | 'complaints'
  | 'logs';

interface AdminOverviewPayload {
  stats: AdminOverviewStats;
  customers: SafeUser[];
  partners: SafeUser[];
  properties: PropertyRecord[];
  bookings: BookingRecord[];
  services: ServiceRecord[];
  plans: SubscriptionPlanRecord[];
  subscriptions: SubscriptionRecord[];
  inspections: InspectionReportRecord[];
  invoices: InvoiceRecord[];
  commissions: PartnerCommissionRecord[];
  complaints: ComplaintRecord[];
  logs: AdminActivityLogRecord[];
}

export const AdminDashboard: React.FC<{
  user: SafeUser;
  catalog: CatalogResponse;
  onCatalogRefresh: () => void;
  onLogout: () => void;
  onHome: () => void;
}> = ({ user, catalog, onCatalogRefresh, onLogout, onHome }) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Booking filter
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [assigningBooking, setAssigningBooking] = useState<BookingRecord | null>(null);
  const [selectedPartnerId, setSelectedPartnerId] = useState('');

  // Service modal
  const [editingService, setEditingService] = useState<Partial<ServiceRecord> | null>(null);

  // Complaint modal
  const [editingComplaint, setEditingComplaint] = useState<ComplaintRecord | null>(null);
  const [compStatus, setCompStatus] = useState<ComplaintStatus>('Resolved');
  const [compResp, setCompResp] = useState('');

  // Plan editing state
  const [planDrafts, setPlanDrafts] = useState<Record<number, { min: string; max: string; def: string }>>({});

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<AdminOverviewPayload>('/api/admin/overview');
      setData(res);
      const drafts: Record<number, { min: string; max: string; def: string }> = {};
      res.plans.forEach((p) => {
        drafts[p.id] = {
          min: String(p.priceMin),
          max: String(p.priceMax),
          def: String(p.defaultMonthlyPrice),
        };
      });
      setPlanDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const approvedPartners = (data?.partners || []).filter(
    (p) => p.partnerProfile?.approvalStatus === 'approved'
  );

  const handleAssignPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningBooking || !selectedPartnerId) return;
    try {
      await apiFetch(`/api/admin/bookings/${assigningBooking.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ partnerId: Number(selectedPartnerId) }),
      });
      setAssigningBooking(null);
      setSelectedPartnerId('');
      showNotice('Partner assigned successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed.');
    }
  };

  const handleBookingStatus = async (bookingId: number, status: BookingStatus) => {
    try {
      await apiFetch(`/api/admin/bookings/${bookingId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      showNotice(`Booking moved to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handlePartnerApproval = async (partnerId: number, status: PartnerApprovalStatus, commissionRate?: number) => {
    try {
      await apiFetch(`/api/admin/partners/${partnerId}/approval`, {
        method: 'POST',
        body: JSON.stringify({ status, commissionRate }),
      });
      showNotice(`Partner updated to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update partner.');
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService) return;
    try {
      await apiFetch('/api/admin/services', {
        method: 'POST',
        body: JSON.stringify({
          id: editingService.id || null,
          name: editingService.name,
          category: editingService.category,
          summary: editingService.summary,
          description: editingService.description || editingService.summary,
          basePrice: Number(editingService.basePrice),
          priceUnit: editingService.priceUnit || 'starting',
          durationLabel: editingService.durationLabel || '2 hrs',
          isActive: editingService.isActive ?? true,
          sortOrder: Number(editingService.sortOrder ?? 10),
          imageUrl: editingService.imageUrl || null,
        }),
      });
      setEditingService(null);
      showNotice('Service saved.');
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save service.');
    }
  };

  const handleSavePlanPrice = async (planId: number) => {
    const draft = planDrafts[planId];
    if (!draft) return;
    try {
      await apiFetch(`/api/admin/plans/${planId}`, {
        method: 'PUT',
        body: JSON.stringify({
          priceMin: Number(draft.min),
          priceMax: Number(draft.max),
          defaultMonthlyPrice: Number(draft.def),
        }),
      });
      showNotice('Subscription pricing updated.');
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update plan.');
    }
  };

  const handleSubStatus = async (subId: number, status: SubscriptionStatus) => {
    try {
      await apiFetch(`/api/admin/subscriptions/${subId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      showNotice(`Subscription set to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.');
    }
  };

  const handleVerifyPayment = async (invoiceId: number, paymentId: number, approve: boolean) => {
    try {
      await apiFetch(`/api/admin/invoices/${invoiceId}/payments/${paymentId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ approve, notes: approve ? 'Verified by admin' : 'Reference mismatch' }),
      });
      showNotice(approve ? 'Payment verified and invoice marked Paid.' : 'Payment rejected.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleMarkCommissionPaid = async (commId: number) => {
    try {
      await apiFetch(`/api/admin/commissions/${commId}/mark-paid`, { method: 'POST', body: '{}' });
      showNotice('Partner payout marked Paid.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.');
    }
  };

  const handleResolveComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingComplaint) return;
    try {
      await apiFetch(`/api/admin/complaints/${editingComplaint.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: compStatus, adminResponse: compResp }),
      });
      setEditingComplaint(null);
      setCompResp('');
      showNotice('Complaint updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.');
    }
  };

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'bookings', label: 'Bookings', icon: FileText },
    { id: 'partners', label: 'Partners', icon: ShieldCheck },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'properties', label: 'Properties', icon: Building2 },
    { id: 'services', label: 'Services & Pricing', icon: Wrench },
    { id: 'subscriptions', label: 'Subscriptions', icon: Repeat },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
    { id: 'invoices', label: 'Invoices & Payments', icon: Receipt },
    { id: 'commissions', label: 'Commissions', icon: IndianRupee },
    { id: 'complaints', label: 'Complaints', icon: HelpCircle },
    { id: 'logs', label: 'Activity Logs', icon: Activity },
  ];

  const filteredBookings = (data?.bookings || []).filter(
    (b) => statusFilter === 'All' || b.status === statusFilter
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <DemoModeNotice dataMode={catalog.dataMode} />
      <div className="flex flex-1">
        <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0F2342] text-white sticky top-0 h-screen">
          <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
            <button type="button" onClick={onHome}><BrandMark tone="light" /></button>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    tab === item.id ? 'bg-[#EA580C] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-white/10 space-y-3 text-xs">
            <div>
              <p className="font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-slate-400">Administrator</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 py-2 font-semibold hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 h-16">
            <div className="flex items-center gap-3 min-w-0">
              <button type="button" onClick={onHome} className="lg:hidden"><BrandMark /></button>
              <h1 className="font-display text-base sm:text-lg font-bold text-[#0F2342] truncate">
                Admin / {navItems.find((i) => i.id === tab)?.label}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={tab}
                onChange={(e) => setTab(e.target.value as AdminTab)}
                className="lg:hidden rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-[#0F2342]"
                aria-label="Admin section"
              >
                {navItems.map((i) => (
                  <option key={i.id} value={i.id}>{i.label}</option>
                ))}
              </select>
              <button type="button" onClick={onLogout} className="lg:hidden rounded-lg border border-slate-300 p-2">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl p-4 sm:p-6 space-y-6">
            {toast && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{toast}</div>}
            {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex justify-between"><span>{error}</span><button onClick={() => setError('')} className="underline text-xs">Dismiss</button></div>}

            {loading || !data ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => <div key={i} className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />)}
              </div>
            ) : (
              <>
                {tab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                      {[
                        { label: 'Total Customers', value: data.stats.totalCustomers },
                        { label: 'Total Properties', value: data.stats.totalProperties },
                        { label: 'Total Bookings', value: data.stats.totalBookings },
                        { label: 'Pending Bookings', value: data.stats.pendingBookings, accent: true },
                        { label: 'Active Subscriptions', value: data.stats.activeSubscriptions },
                        { label: 'Monthly Revenue', value: formatINR(data.stats.monthlyRevenue), mono: true },
                      ].map((kpi) => (
                        <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-5">
                          <p className="text-xs text-slate-500">{kpi.label}</p>
                          <p
                            className={`mt-1.5 text-2xl font-bold tabular-nums ${
                              kpi.mono ? 'font-mono' : 'font-display'
                            } ${kpi.accent ? 'text-[#EA580C]' : 'text-[#0F2342]'}`}
                          >
                            {kpi.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <button
                        type="button"
                        onClick={() => setTab('partners')}
                        className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#EA580C] transition-colors"
                      >
                        <p className="text-xs text-slate-500">Partner Approvals Pending</p>
                        <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">
                          {data.stats.pendingPartnerApprovals}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('invoices')}
                        className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#EA580C] transition-colors"
                      >
                        <p className="text-xs text-slate-500">Payments Awaiting Verification</p>
                        <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">
                          {data.stats.pendingPayments}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('complaints')}
                        className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#EA580C] transition-colors"
                      >
                        <p className="text-xs text-slate-500">Open Customer Complaints</p>
                        <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">
                          {data.stats.openComplaints}
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {tab === 'bookings' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-200/70 p-1 w-fit">
                      {['All', ...BOOKING_STATUS_FLOW].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusFilter(st)}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                            statusFilter === st ? 'bg-white text-[#0F2342] shadow-sm' : 'text-slate-600 hover:text-[#0F2342]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>

                    {filteredBookings.length === 0 ? (
                      <EmptyState title="No bookings match this filter" description="Switch status tabs to inspect other requests." />
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                              <th className="px-4 py-3 font-semibold">Code</th>
                              <th className="px-4 py-3 font-semibold">Customer &amp; Property</th>
                              <th className="px-4 py-3 font-semibold">Service</th>
                              <th className="px-4 py-3 font-semibold">Partner</th>
                              <th className="px-4 py-3 font-semibold">Status</th>
                              <th className="px-4 py-3 font-semibold text-right">Manage</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredBookings.map((b) => (
                              <tr key={b.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F2342]">
                                  {b.bookingCode}
                                  <div className="text-[11px] font-normal text-slate-400">{formatDateShort(b.preferredDate)}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-[#0F2342]">{b.customerName}</div>
                                  <div className="text-xs text-slate-500">{b.propertyLabel} · {b.propertyLocality}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <div>{b.serviceName}</div>
                                  <div className="font-mono text-xs text-slate-500">{formatINR(b.quotedAmount)}</div>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-700">{b.assignedPartnerName || 'Unassigned'}</td>
                                <td className="px-4 py-3"><StatusLabel status={b.status} /></td>
                                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAssigningBooking(b);
                                      setSelectedPartnerId(b.assignedPartnerId ? String(b.assignedPartnerId) : (approvedPartners[0]?.id ? String(approvedPartners[0].id) : ''));
                                    }}
                                    className="rounded-md bg-[#0F2342] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#17325C]"
                                  >
                                    Assign
                                  </button>
                                  <select
                                    value={b.status}
                                    onChange={(e) => handleBookingStatus(b.id, e.target.value as BookingStatus)}
                                    className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                                    aria-label="Update booking status"
                                  >
                                    {BOOKING_STATUS_FLOW.map((s) => (
                                      <option key={s} value={s}>{s}</option>
                                    ))}
                                  </select>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'partners' && (
                  <div className="space-y-4">
                    {data.partners.map((p) => (
                      <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-3">
                            <h3 className="font-display text-base font-bold text-[#0F2342]">{p.fullName}</h3>
                            <StatusLabel status={p.partnerProfile?.approvalStatus || 'pending'} />
                          </div>
                          <p className="text-xs text-slate-600">
                            {p.partnerProfile?.primarySkill} · {p.partnerProfile?.experienceYears} yrs · {p.partnerProfile?.serviceArea}
                          </p>
                          <p className="text-xs text-slate-500">
                            {p.email} · {p.phone} · ID: {p.partnerProfile?.idProofType} (••••{p.partnerProfile?.idProofLast4}) · Commission: {p.partnerProfile?.commissionRate}%
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handlePartnerApproval(p.id, 'approved')}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePartnerApproval(p.id, 'rejected')}
                            className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePartnerApproval(p.id, 'suspended')}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Suspend
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {tab === 'customers' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Name</th>
                          <th className="px-5 py-3 font-semibold">Contact</th>
                          <th className="px-5 py-3 font-semibold">Location</th>
                          <th className="px-5 py-3 font-semibold">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.customers.map((c) => (
                          <tr key={c.id}>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{c.fullName}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">{c.email}<br />{c.phone}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              {c.customerProfile?.city || 'Dibrugarh'}
                              {c.customerProfile?.isNriOrOutstation ? ' · Outstation/NRI' : ''}
                            </td>
                            <td className="px-5 py-3 font-mono text-xs text-slate-500">{formatDateShort(c.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === 'properties' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Property</th>
                          <th className="px-5 py-3 font-semibold">Owner</th>
                          <th className="px-5 py-3 font-semibold">Type &amp; Size</th>
                          <th className="px-5 py-3 font-semibold">Address</th>
                          <th className="px-5 py-3 font-semibold">Occupancy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.properties.map((p) => (
                          <tr key={p.id}>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{p.label}</td>
                            <td className="px-5 py-3 text-slate-700">{p.customerName}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">{p.propertyType.replace('_', ' ')} · {p.areaSqft} sq ft</td>
                            <td className="px-5 py-3 text-xs text-slate-600">{p.addressLine}, {p.locality} ({p.pincode})</td>
                            <td className="px-5 py-3 text-xs text-slate-700">{p.occupancyStatus.replace('_', ' ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === 'services' && (
                  <div className="space-y-4">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingService({
                            name: '',
                            category: 'Property Care',
                            summary: '',
                            description: '',
                            basePrice: 599,
                            priceUnit: 'starting',
                            durationLabel: '2 hrs',
                            isActive: true,
                            sortOrder: data.services.length + 1,
                          })
                        }
                        className="inline-flex items-center gap-2 rounded-lg bg-[#EA580C] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#C2410C]"
                      >
                        <Plus className="h-4 w-4" />
                        Add Service
                      </button>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Service</th>
                            <th className="px-5 py-3 font-semibold">Category</th>
                            <th className="px-5 py-3 font-semibold">Price</th>
                            <th className="px-5 py-3 font-semibold">Status</th>
                            <th className="px-5 py-3 font-semibold text-right">Edit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.services.map((s) => (
                            <tr key={s.id}>
                              <td className="px-5 py-3 font-semibold text-[#0F2342]">{s.name}</td>
                              <td className="px-5 py-3 text-xs text-slate-600">{s.category}</td>
                              <td className="px-5 py-3 font-mono tabular-nums">{formatINR(s.basePrice)} <span className="font-sans text-xs text-slate-400">{s.priceUnit}</span></td>
                              <td className="px-5 py-3"><StatusLabel status={s.isActive ? 'Active' : 'Void'} /></td>
                              <td className="px-5 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setEditingService(s)}
                                  className="text-xs font-semibold text-[#EA580C] hover:underline"
                                >
                                  Edit
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'subscriptions' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {data.plans.map((p) => {
                        const draft = planDrafts[p.id] || { min: String(p.priceMin), max: String(p.priceMax), def: String(p.defaultMonthlyPrice) };
                        return (
                          <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                            <h3 className="font-display text-base font-bold text-[#0F2342]">{p.name} Pricing</h3>
                            <div className="grid grid-cols-3 gap-3 text-xs">
                              <div>
                                <label className="block text-slate-500 mb-1">Min (₹)</label>
                                <input
                                  type="number"
                                  value={draft.min}
                                  onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.id]: { ...draft, min: e.target.value } }))}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-slate-500 mb-1">Max (₹)</label>
                                <input
                                  type="number"
                                  value={draft.max}
                                  onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.id]: { ...draft, max: e.target.value } }))}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-slate-500 mb-1">Active Rate (₹)</label>
                                <input
                                  type="number"
                                  value={draft.def}
                                  onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.id]: { ...draft, def: e.target.value } }))}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                                />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSavePlanPrice(p.id)}
                              className="rounded-lg bg-[#0F2342] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#17325C]"
                            >
                              Update Plan Price
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Customer</th>
                            <th className="px-5 py-3 font-semibold">Plan &amp; Property</th>
                            <th className="px-5 py-3 font-semibold">Fee</th>
                            <th className="px-5 py-3 font-semibold">Status</th>
                            <th className="px-5 py-3 font-semibold text-right">Change</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.subscriptions.map((s) => (
                            <tr key={s.id}>
                              <td className="px-5 py-3 font-semibold text-[#0F2342]">{s.customerName}</td>
                              <td className="px-5 py-3 text-xs text-slate-600">{s.planName} · {s.propertyLabel}</td>
                              <td className="px-5 py-3 font-mono tabular-nums">{formatINR(s.monthlyFee)}</td>
                              <td className="px-5 py-3"><StatusLabel status={s.status} /></td>
                              <td className="px-5 py-3 text-right">
                                <select
                                  value={s.status}
                                  onChange={(e) => handleSubStatus(s.id, e.target.value as SubscriptionStatus)}
                                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                                >
                                  <option value="Pending Payment">Pending Payment</option>
                                  <option value="Active">Active</option>
                                  <option value="Paused">Paused</option>
                                  <option value="Cancelled">Cancelled</option>
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'inspections' && (
                  <div className="space-y-6">
                    {data.properties.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-white p-6">
                        <h2 className="font-display text-base font-bold text-[#0F2342] mb-4">Create Inspection Report</h2>
                        <CreateInspectionForm
                          properties={data.properties}
                          onCreated={() => { showNotice('Inspection report published.'); loadData(); }}
                        />
                      </div>
                    )}
                    <div className="space-y-4">
                      {data.inspections.map((r) => <InspectionReportCard key={r.id} report={r} />)}
                    </div>
                  </div>
                )}

                {tab === 'invoices' && (
                  <div className="space-y-4">
                    {data.invoices.map((inv) => (
                      <div key={inv.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <p className="font-mono text-xs text-slate-500">{inv.invoiceNumber} · Due {formatDateShort(inv.dueDate)}</p>
                            <h3 className="font-semibold text-[#0F2342]">{inv.description}</h3>
                            <p className="text-xs text-slate-500">Customer: {inv.customerName}</p>
                          </div>
                          <div className="text-right">
                            <StatusLabel status={inv.status} />
                            <p className="font-mono text-base font-bold text-[#0F2342] tabular-nums">{formatINR(inv.totalAmount)}</p>
                          </div>
                        </div>

                        {inv.payments.length > 0 && (
                          <div className="border-t border-slate-100 pt-3 space-y-2">
                            {inv.payments.map((pay) => (
                              <div key={pay.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                                <div>
                                  <span className="font-semibold text-[#0F2342]">
                                    {pay.method === 'upi_manual' ? 'UPI' : 'Cash'} · {formatINR(pay.amount)}
                                  </span>
                                  <span className="mx-2 text-slate-300">|</span>
                                  <span className="font-mono text-slate-700">Ref: {pay.utrOrReference}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <StatusLabel status={pay.verificationStatus} />
                                  {pay.verificationStatus === 'Pending Verification' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleVerifyPayment(inv.id, pay.id, true)}
                                        className="rounded bg-emerald-700 px-2.5 py-1 text-white font-semibold hover:bg-emerald-800"
                                      >
                                        Verify
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleVerifyPayment(inv.id, pay.id, false)}
                                        className="rounded border border-rose-200 px-2.5 py-1 text-rose-700 font-semibold hover:bg-rose-50"
                                      >
                                        Reject
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {tab === 'commissions' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Partner</th>
                          <th className="px-5 py-3 font-semibold">Booking</th>
                          <th className="px-5 py-3 font-semibold">Gross</th>
                          <th className="px-5 py-3 font-semibold">Platform Fee</th>
                          <th className="px-5 py-3 font-semibold">Partner Payout</th>
                          <th className="px-5 py-3 font-semibold">Status</th>
                          <th className="px-5 py-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.commissions.map((c) => (
                          <tr key={c.id}>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{c.partnerName}</td>
                            <td className="px-5 py-3 font-mono text-xs">{c.bookingCode}</td>
                            <td className="px-5 py-3 font-mono tabular-nums">{formatINR(c.grossAmount)}</td>
                            <td className="px-5 py-3 font-mono tabular-nums text-slate-500">{formatINR(c.platformFee)} ({c.commissionRate}%)</td>
                            <td className="px-5 py-3 font-mono tabular-nums font-bold">{formatINR(c.partnerPayout)}</td>
                            <td className="px-5 py-3"><StatusLabel status={c.payoutStatus} /></td>
                            <td className="px-5 py-3 text-right">
                              {c.payoutStatus === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkCommissionPaid(c.id)}
                                  className="rounded-md bg-[#0F2342] px-3 py-1 text-xs font-semibold text-white hover:bg-[#17325C]"
                                >
                                  Mark Paid
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === 'complaints' && (
                  <div className="space-y-3">
                    {data.complaints.length === 0 ? (
                      <EmptyState title="No complaints" description="Customer support tickets will appear here." />
                    ) : (
                      data.complaints.map((c) => (
                        <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1 max-w-2xl">
                            <div className="flex items-center gap-3">
                              <h3 className="font-semibold text-[#0F2342]">{c.subject}</h3>
                              <StatusLabel status={c.status} />
                            </div>
                            <p className="text-xs text-slate-500">{c.customerName} {c.bookingCode ? `· ${c.bookingCode}` : ''} · {formatDateTimeShort(c.createdAt)}</p>
                            <p className="text-sm text-slate-700">{c.description}</p>
                            {c.adminResponse && (
                              <p className="text-xs text-emerald-800 bg-emerald-50 rounded p-2"><strong>Response:</strong> {c.adminResponse}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingComplaint(c);
                              setCompStatus(c.status);
                              setCompResp(c.adminResponse);
                            }}
                            className="rounded-lg bg-[#0F2342] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#17325C]"
                          >
                            Respond
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {tab === 'logs' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Timestamp</th>
                          <th className="px-5 py-3 font-semibold">Admin</th>
                          <th className="px-5 py-3 font-semibold">Action</th>
                          <th className="px-5 py-3 font-semibold">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.logs.map((l) => (
                          <tr key={l.id}>
                            <td className="px-5 py-3 font-mono text-slate-500 whitespace-nowrap">{formatDateTimeShort(l.createdAt)}</td>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{l.adminName}</td>
                            <td className="px-5 py-3 font-mono text-[#EA580C]">{l.action}</td>
                            <td className="px-5 py-3 text-slate-700">{l.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Assign Partner Modal */}
      <Modal open={Boolean(assigningBooking)} onClose={() => setAssigningBooking(null)} title={`Assign Partner — ${assigningBooking?.bookingCode || ''}`}>
        {approvedPartners.length === 0 ? (
          <p className="text-sm text-slate-600">No approved service partners yet. Approve a partner first under the Partners tab.</p>
        ) : (
          <form onSubmit={handleAssignPartner} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Approved Partner</label>
              <select
                required
                value={selectedPartnerId}
                onChange={(e) => setSelectedPartnerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="">Select partner...</option>
                {approvedPartners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} — {p.partnerProfile?.primarySkill}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
              Confirm Assignment
            </button>
          </form>
        )}
      </Modal>

      {/* Edit/Create Service Modal */}
      <Modal open={Boolean(editingService)} onClose={() => setEditingService(null)} title={editingService?.id ? 'Edit Service' : 'Add Service'}>
        {editingService && (
          <form onSubmit={handleSaveService} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Service Name</label>
                <input required value={editingService.name || ''} onChange={(e) => setEditingService({ ...editingService, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <input required value={editingService.category || ''} onChange={(e) => setEditingService({ ...editingService, category: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Base Price (₹)</label>
                <input type="number" min={0} required value={editingService.basePrice ?? 0} onChange={(e) => setEditingService({ ...editingService, basePrice: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Price Unit</label>
                <input required value={editingService.priceUnit || ''} onChange={(e) => setEditingService({ ...editingService, priceUnit: e.target.value })} placeholder="per visit / starting / per sq ft" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Short Summary</label>
              <input required value={editingService.summary || ''} onChange={(e) => setEditingService({ ...editingService, summary: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Description</label>
              <textarea rows={3} required value={editingService.description || ''} onChange={(e) => setEditingService({ ...editingService, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={editingService.isActive ?? true} onChange={(e) => setEditingService({ ...editingService, isActive: e.target.checked })} className="h-4 w-4 rounded" />
              Active (visible on customer storefront)
            </label>
            <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
              Save Service
            </button>
          </form>
        )}
      </Modal>

      {/* Respond Complaint Modal */}
      <Modal open={Boolean(editingComplaint)} onClose={() => setEditingComplaint(null)} title="Respond to Complaint">
        <form onSubmit={handleResolveComplaint} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select value={compStatus} onChange={(e) => setCompStatus(e.target.value as ComplaintStatus)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="Open">Open</option>
              <option value="In Review">In Review</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Response</label>
            <textarea rows={3} required value={compResp} onChange={(e) => setCompResp(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#0F2342] py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]">
            Save Update
          </button>
        </form>
      </Modal>
    </div>
  );
};
