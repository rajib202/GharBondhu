import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Camera,
  ClipboardCheck,
  Eye,
  IndianRupee,
  LogOut,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Star,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
import type {
  BookingRecord,
  CatalogResponse,
  EffectiveCommissionInfo,
  InspectionReportRecord,
  NotificationRecord,
  PartnerCommissionRecord,
  PricingType,
  ProviderAvailabilityStatus,
  ProviderCashCollectionRecord,
  ProviderCashLiabilityRecord,
  ProviderEarningRecord,
  ProviderFinancialSummary,
  ProviderPayoutRecord,
  ProviderPayoutRequestRecord,
  SafeUser,
} from '../shared/types.ts';
import { apiFetch, formatDateShort, formatDateTimeShort, formatINR, uploadSinglePhoto } from '../lib/api.ts';
import { PWAInstallButton } from '../lib/pwa.tsx';
import { CreateInspectionForm, InspectionReportCard } from './InspectionReportView.tsx';
import { BrandMark, DemoModeNotice, EmptyState, Modal, SafeImage, StatusLabel, WhatsAppLink } from './ui/Primitives.tsx';

type PartnerTab = 'jobs' | 'coverage' | 'inspections' | 'earnings' | 'reviews' | 'profile';

interface PartnerReviewRow {
  bookingCode: string;
  serviceName: string;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface PartnerOverviewPayload {
  profile: SafeUser;
  effectiveCommission?: EffectiveCommissionInfo;
  jobs: BookingRecord[];
  commissions: PartnerCommissionRecord[];
  earnings: ProviderEarningRecord[];
  payouts: ProviderPayoutRecord[];
  inspections: InspectionReportRecord[];
  notifications: NotificationRecord[];
  reviews: PartnerReviewRow[];
}

interface PartnerFinancePayload {
  summary: ProviderFinancialSummary;
  earnings: ProviderEarningRecord[];
  cashLiabilities: ProviderCashLiabilityRecord[];
  cashCollections: ProviderCashCollectionRecord[];
  payoutRequests: ProviderPayoutRequestRecord[];
  payouts: ProviderPayoutRecord[];
}

export const PartnerDashboard: React.FC<{
  user: SafeUser;
  catalog: CatalogResponse;
  onUserUpdated: (user: SafeUser) => void;
  onLogout: () => void;
  onHome: () => void;
}> = ({ user, catalog, onUserUpdated, onLogout, onHome }) => {
  const [tab, setTab] = useState<PartnerTab>('jobs');
  const [data, setData] = useState<PartnerOverviewPayload | null>(null);
  const [finance, setFinance] = useState<PartnerFinancePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Complete job modal
  const [completingJob, setCompletingJob] = useState<BookingRecord | null>(null);
  const [completionNotes, setCompletionNotes] = useState('');
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState<'before' | 'after' | null>(null);

  // Reject modal
  const [rejectingJob, setRejectingJob] = useState<BookingRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Withdrawal request form
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState<'upi' | 'bank_transfer'>(
    user.partnerProfile?.upiId ? 'upi' : 'bank_transfer'
  );
  const [withdrawDest, setWithdrawDest] = useState(
    user.partnerProfile?.upiId ||
      (user.partnerProfile?.bankAccountLast4
        ? `${user.partnerProfile.bankAccountName || user.fullName} (••••${user.partnerProfile.bankAccountLast4}, ${user.partnerProfile.ifscCode})`
        : '')
  );
  const [withdrawNotes, setWithdrawNotes] = useState('');
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  // Profile form
  const [businessName, setBusinessName] = useState(user.partnerProfile?.businessName || '');
  const [skill, setSkill] = useState(user.partnerProfile?.primarySkill || '');
  const [area, setArea] = useState(user.partnerProfile?.serviceArea || '');
  const [bio, setBio] = useState(user.partnerProfile?.bio || '');

  // Marketplace coverage & pricing state
  const [availabilityStatus, setAvailabilityStatus] = useState<ProviderAvailabilityStatus>(
    user.partnerProfile?.availabilityStatus || 'available'
  );
  const [workingHours, setWorkingHours] = useState(user.partnerProfile?.workingHours || '09:00 AM – 06:00 PM');
  const [selectedAreaIds, setSelectedAreaIds] = useState<number[]>(
    user.partnerProfile?.serviceAreas?.map((a) => a.serviceAreaId) || []
  );
  const [serviceDrafts, setServiceDrafts] = useState<
    Record<number, { enabled: boolean; customPrice: string; pricingType: PricingType }>
  >({});

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const syncDraftsFromProfile = useCallback(
    (profile: SafeUser) => {
      const pp = profile.partnerProfile;
      setBusinessName(pp?.businessName || '');
      setSkill(pp?.primarySkill || '');
      setArea(pp?.serviceArea || '');
      setBio(pp?.bio || '');
      setAvailabilityStatus(pp?.availabilityStatus || 'available');
      setWorkingHours(pp?.workingHours || '09:00 AM – 06:00 PM');
      setSelectedAreaIds(pp?.serviceAreas?.map((a) => a.serviceAreaId) || []);

      const next: Record<number, { enabled: boolean; customPrice: string; pricingType: PricingType }> = {};
      catalog.services.forEach((s) => {
        const existing = pp?.servicesOffered?.find((o) => o.serviceId === s.id);
        next[s.id] = {
          enabled: Boolean(existing?.isActive),
          customPrice: existing?.customPrice !== null && existing?.customPrice !== undefined ? String(existing.customPrice) : String(s.basePrice),
          pricingType: existing?.pricingType || s.pricingType,
        };
      });
      setServiceDrafts(next);
    },
    [catalog.services]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, fin] = await Promise.all([
        apiFetch<PartnerOverviewPayload>('/api/partner/overview'),
        apiFetch<PartnerFinancePayload>('/api/partner/finance'),
      ]);
      setData(res);
      setFinance(fin);
      onUserUpdated(res.profile);
      syncDraftsFromProfile(res.profile);
      if (fin.summary.availableBalance > 0) {
        setWithdrawAmount((prev) => prev || String(fin.summary.availableBalance));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load provider dashboard.');
    } finally {
      setLoading(false);
    }
  }, [onUserUpdated, syncDraftsFromProfile]);

  useEffect(() => {
    loadData();
  }, []);

  const profile = data?.profile || user;
  const pp = profile.partnerProfile;
  const approvalStatus = pp?.approvalStatus || 'pending';
  const isApproved = approvalStatus === 'approved';
  const providerCity = useMemo(
    () => catalog.cities.find((c) => c.id === pp?.cityId) || null,
    [catalog.cities, pp?.cityId]
  );

  const handleAccept = async (jobId: number) => {
    try {
      await apiFetch(`/api/partner/jobs/${jobId}/accept`, { method: 'POST', body: '{}' });
      showNotice('Job accepted.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept job.');
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingJob) return;
    try {
      await apiFetch(`/api/partner/jobs/${rejectingJob.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      setRejectingJob(null);
      setRejectReason('');
      showNotice('Job declined and marked Rejected for re-assignment.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decline job.');
    }
  };

  const handleStartJob = async (jobId: number) => {
    try {
      await apiFetch(`/api/partner/jobs/${jobId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'In Progress', note: 'Provider arrived on site and began work' }),
      });
      showNotice('Job marked In Progress.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update job.');
    }
  };

  const handlePhotoUpload = async (which: 'before' | 'after', file: File) => {
    setUploading(which);
    try {
      const url = await uploadSinglePhoto(file);
      if (which === 'before') setBeforeUrl(url);
      else setAfterUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(null);
    }
  };

  const handleCompleteJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingJob) return;
    if (!beforeUrl || !afterUrl) {
      setError('Both Before Work Photo and After Work Photo are mandatory before marking a job Completed.');
      return;
    }
    try {
      await apiFetch(`/api/partner/jobs/${completingJob.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'Completed',
          note: 'Work completed with verified Before & After photos',
          completionNotes,
          beforePhotoUrl: beforeUrl,
          afterPhotoUrl: afterUrl,
        }),
      });
      setCompletingJob(null);
      setCompletionNotes('');
      setBeforeUrl(null);
      setAfterUrl(null);
      showNotice('Job completed and earning recorded under platform commission split.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete job.');
    }
  };

  const handleSubmitWithdrawRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(withdrawAmount);
    if (!amt || amt <= 0) {
      setError('Enter a valid withdrawal amount.');
      return;
    }
    setSubmittingWithdraw(true);
    try {
      await apiFetch('/api/partner/payout-requests', {
        method: 'POST',
        body: JSON.stringify({
          requestedAmount: amt,
          paymentMethod: withdrawMethod,
          payoutDestination: withdrawDest.trim(),
          providerNotes: withdrawNotes.trim(),
        }),
      });
      setWithdrawNotes('');
      setWithdrawAmount('');
      showNotice('Withdrawal request submitted for Super Admin review.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit withdrawal request.');
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  const handleSaveMarketplaceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const services = Object.entries(serviceDrafts)
        .filter(([, draft]) => draft.enabled)
        .map(([serviceId, draft]) => ({
          serviceId: Number(serviceId),
          customPrice: draft.customPrice.trim() === '' ? null : Number(draft.customPrice),
          pricingType: draft.pricingType,
          isActive: true,
        }));
      const res = await apiFetch<{ profile: SafeUser }>('/api/partner/marketplace-settings', {
        method: 'PUT',
        body: JSON.stringify({
          availabilityStatus,
          workingHours,
          serviceAreaIds: selectedAreaIds,
          services,
        }),
      });
      onUserUpdated(res.profile);
      showNotice('Availability, services, and service area coverage saved.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save coverage settings.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: SafeUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ businessName, primarySkill: skill, serviceArea: area, bio }),
      });
      onUserUpdated(res.user);
      showNotice('Provider profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    }
  };

  const toggleArea = (areaId: number) => {
    setSelectedAreaIds((prev) =>
      prev.includes(areaId) ? prev.filter((id) => id !== areaId) : [...prev, areaId]
    );
  };

  const earningsList = finance?.earnings || data?.earnings || [];
  const summary = finance?.summary;
  const totalGross = summary?.grossBookingValue ?? earningsList.reduce((s, e) => s + e.grossAmount, 0);
  const totalEarned = summary?.totalProviderShare ?? earningsList.reduce((s, e) => s + e.providerEarning, 0);
  const totalPlatformFee = summary?.totalPlatformCommission ?? earningsList.reduce((s, e) => s + e.platformCommission, 0);
  const availableBalance = summary?.availableBalance ?? 0;

  const assignedPropertyChoices = Array.from(
    new Map((data?.jobs || []).map((j) => [j.propertyId, { id: j.propertyId, label: `${j.propertyLabel} (${j.propertyLocality})` }])).values()
  );

  const navItems: { id: PartnerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'jobs', label: 'Assigned Jobs', icon: Briefcase },
    { id: 'coverage', label: 'Areas & Services', icon: MapPin },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
    { id: 'earnings', label: 'Earnings & Payouts', icon: IndianRupee },
    { id: 'reviews', label: 'Reviews', icon: Star },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <DemoModeNotice dataMode={catalog.dataMode} />
      <div className="flex flex-1">
        <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-[#0F2342] text-white sticky top-0 h-screen">
          <div className="flex items-center px-5 h-16 border-b border-white/10">
            <button type="button" onClick={onHome}><BrandMark tone="light" /></button>
          </div>
          <nav className="flex-1 p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    tab === item.id ? 'bg-[#EA580C] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-white/10 space-y-3 text-xs">
            <div>
              <p className="font-semibold text-white">{profile.fullName}</p>
              <p className="text-slate-400">
                Service Provider {pp?.cityName ? `· ${pp.cityName}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 py-2 text-xs font-semibold hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 h-16">
            <div className="flex items-center gap-3">
              <button type="button" onClick={onHome} className="lg:hidden"><BrandMark /></button>
              <h1 className="font-display text-base sm:text-lg font-bold text-[#0F2342]">
                {navItems.find((i) => i.id === tab)?.label}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <PWAInstallButton variant="light" />
              <WhatsAppLink phone={catalog.whatsappNumber} message={`Hello GharBondhu Ops, Provider ${profile.fullName} checking in.`} label="Ops Help" />
              <button type="button" onClick={onLogout} className="lg:hidden rounded-lg border border-slate-300 p-2" aria-label="Sign out">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl p-4 sm:p-6 space-y-6">
            {/* Verification Status Banner */}
            <div
              className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm ${
                isApproved
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {isApproved ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
                <span>
                  {isApproved
                    ? data?.effectiveCommission
                      ? `Verified GharBondhu Provider${pp?.cityName ? ` · ${pp.cityName}` : ''} · Effective payout split: ${data.effectiveCommission.providerPercent}% you / ${data.effectiveCommission.platformPercent}% platform (${data.effectiveCommission.description})${data.effectiveCommission.hasCategoryOverrides ? ' · Category rules may apply per service' : ''}`
                      : `Verified GharBondhu Provider${pp?.cityName ? ` · ${pp.cityName}` : ''}`
                    : `Verification Status: ${approvalStatus}. An administrator must approve your account before jobs can be assigned.`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <StatusLabel status={pp?.availabilityStatus || 'available'} />
                <StatusLabel status={approvalStatus} />
              </div>
            </div>

            {toast && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{toast}</div>}
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-4">
                <span>{error}</span>
                <button type="button" onClick={() => setError('')} className="text-xs font-semibold underline">Dismiss</button>
              </div>
            )}

            {loading || !data ? (
              <div className="h-40 rounded-xl border border-slate-200 bg-white animate-pulse" />
            ) : (
              <>
                {tab === 'jobs' && (
                  <div className="space-y-4">
                    {data.jobs.length === 0 ? (
                      <EmptyState
                        title="No jobs assigned yet"
                        description={`When a GharBondhu ${pp?.cityName || 'local'} admin assigns a service visit matching your approved area and skills, it will appear here.`}
                      />
                    ) : (
                      data.jobs.map((job) => (
                        <article key={job.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <p className="font-mono text-xs text-slate-500">
                                {job.bookingCode} · {formatDateShort(job.preferredDate)} · {job.preferredSlot}
                              </p>
                              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2342]">{job.serviceName}</h3>
                              <p className="text-sm text-slate-600">
                                {job.propertyLabel} — {job.propertyAddress}, {job.serviceAreaName || job.propertyLocality}
                                {job.cityName ? `, ${job.cityName}` : ''}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">Customer: {job.customerName} ({job.customerPhone})</p>
                            </div>
                            <div className="text-right">
                              <StatusLabel status={job.status} />
                              <p className="mt-1 font-mono text-sm font-bold text-[#0F2342] tabular-nums">{formatINR(job.quotedAmount)}</p>
                            </div>
                          </div>
                          {job.customerNotes && (
                            <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                              <strong>Customer note:</strong> {job.customerNotes}
                            </p>
                          )}
                          {(job.beforePhotoUrl || job.afterPhotoUrl) && (
                            <div className="grid grid-cols-2 gap-3 max-w-sm">
                              {job.beforePhotoUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewUrl(job.beforePhotoUrl)}
                                  className="text-left overflow-hidden rounded-lg border border-slate-200 hover:border-[#0F2342]"
                                >
                                  <div className="aspect-[4/3]"><SafeImage src={job.beforePhotoUrl} alt="Before work" /></div>
                                  <p className="px-2 py-1 text-[10px] font-semibold text-slate-600 flex items-center justify-between">
                                    <span>Before Photo</span>
                                    <Eye className="h-3 w-3" />
                                  </p>
                                </button>
                              )}
                              {job.afterPhotoUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewUrl(job.afterPhotoUrl)}
                                  className="text-left overflow-hidden rounded-lg border border-slate-200 hover:border-[#0F2342]"
                                >
                                  <div className="aspect-[4/3]"><SafeImage src={job.afterPhotoUrl} alt="After work" /></div>
                                  <p className="px-2 py-1 text-[10px] font-semibold text-slate-600 flex items-center justify-between">
                                    <span>After Photo</span>
                                    <Eye className="h-3 w-3" />
                                  </p>
                                </button>
                              )}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2.5">
                            {job.status === 'Partner Assigned' && (
                              <>
                                <button
                                  type="button"
                                  disabled={!isApproved}
                                  onClick={() => handleAccept(job.id)}
                                  className="rounded-lg bg-[#0F2342] px-4 py-2 text-xs font-semibold text-white hover:bg-[#17325C] disabled:opacity-50"
                                >
                                  Accept Job
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRejectingJob(job)}
                                  className="rounded-lg border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  Reject Job
                                </button>
                              </>
                            )}
                            {job.status === 'Accepted' && (
                              <button
                                type="button"
                                onClick={() => handleStartJob(job.id)}
                                className="rounded-lg bg-[#0F2342] px-4 py-2 text-xs font-semibold text-white hover:bg-[#17325C]"
                              >
                                Start Work (In Progress)
                              </button>
                            )}
                            {['Accepted', 'In Progress'].includes(job.status) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCompletingJob(job);
                                  setCompletionNotes(job.completionNotes || '');
                                  setBeforeUrl(job.beforePhotoUrl);
                                  setAfterUrl(job.afterPhotoUrl);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C]"
                              >
                                <Camera className="h-3.5 w-3.5" />
                                Upload Before/After &amp; Complete
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                )}

                {tab === 'coverage' && (
                  <form onSubmit={handleSaveMarketplaceSettings} className="space-y-6">
                    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Availability &amp; Working Hours</h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Availability Status</label>
                          <select
                            value={availabilityStatus}
                            onChange={(e) => setAvailabilityStatus(e.target.value as ProviderAvailabilityStatus)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          >
                            <option value="available">Available for bookings</option>
                            <option value="busy">Busy (temporarily full)</option>
                            <option value="offline">Offline</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Working Hours</label>
                          <input
                            required
                            value={workingHours}
                            onChange={(e) => setWorkingHours(e.target.value)}
                            placeholder="09:00 AM – 06:00 PM"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#0F2342]">
                          Service Areas {providerCity ? `in ${providerCity.name}` : ''}
                        </h2>
                        <span className="text-xs text-slate-500">New areas require admin approval before live dispatch</span>
                      </div>
                      {providerCity ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {providerCity.areas.map((a) => {
                            const checked = selectedAreaIds.includes(a.id);
                            const existing = pp?.serviceAreas?.find((sa) => sa.serviceAreaId === a.id);
                            return (
                              <label
                                key={a.id}
                                className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-xs cursor-pointer ${
                                  checked ? 'border-[#0F2342] bg-slate-50' : 'border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <span className="flex items-start gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleArea(a.id)}
                                    className="mt-0.5 h-4 w-4 rounded"
                                  />
                                  <span>
                                    <span className="font-semibold text-[#0F2342] block">{a.name}</span>
                                    <span className="text-slate-500 font-mono">{a.pincodes.join(', ')}</span>
                                  </span>
                                </span>
                                {existing && <StatusLabel status={existing.approvalStatus} />}
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">Your account is pending city assignment by a Super Admin.</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Services Offered &amp; Pricing</h2>
                      <div className="divide-y divide-slate-100 max-h-[26rem] overflow-y-auto pr-1">
                        {catalog.services.map((s) => {
                          const draft = serviceDrafts[s.id] || {
                            enabled: false,
                            customPrice: String(s.basePrice),
                            pricingType: s.pricingType,
                          };
                          return (
                            <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                              <label className="flex items-center gap-2.5 min-w-[220px] flex-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={draft.enabled}
                                  onChange={(e) =>
                                    setServiceDrafts((prev) => ({
                                      ...prev,
                                      [s.id]: { ...draft, enabled: e.target.checked },
                                    }))
                                  }
                                  className="h-4 w-4 rounded"
                                />
                                <span>
                                  <span className="text-sm font-semibold text-[#0F2342] block">{s.name}</span>
                                  <span className="text-[11px] text-slate-500">{s.category}</span>
                                </span>
                              </label>
                              {draft.enabled && (
                                <div className="flex items-center gap-2">
                                  <select
                                    value={draft.pricingType}
                                    onChange={(e) =>
                                      setServiceDrafts((prev) => ({
                                        ...prev,
                                        [s.id]: { ...draft, pricingType: e.target.value as PricingType },
                                      }))
                                    }
                                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                                  >
                                    <option value="fixed">Fixed</option>
                                    <option value="quotation">Quotation</option>
                                  </select>
                                  <input
                                    type="number"
                                    min={0}
                                    value={draft.customPrice}
                                    onChange={(e) =>
                                      setServiceDrafts((prev) => ({
                                        ...prev,
                                        [s.id]: { ...draft, customPrice: e.target.value },
                                      }))
                                    }
                                    placeholder="₹"
                                    className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="rounded-lg bg-[#EA580C] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]"
                    >
                      Save Coverage &amp; Pricing
                    </button>
                  </form>
                )}

                {tab === 'inspections' && (
                  <div className="space-y-6">
                    {isApproved && assignedPropertyChoices.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-white p-6">
                        <h2 className="font-display text-base font-bold text-[#0F2342] mb-4">Submit New Property Inspection Report</h2>
                        <CreateInspectionForm
                          properties={assignedPropertyChoices}
                          onCreated={() => { showNotice('Inspection report published to customer.'); loadData(); }}
                        />
                      </div>
                    )}
                    <div className="space-y-4">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Submitted Reports</h2>
                      {data.inspections.length === 0 ? (
                        <EmptyState title="No inspection reports yet" description="Reports you submit for assigned properties appear here." />
                      ) : (
                        data.inspections.map((r) => <InspectionReportCard key={r.id} report={r} />)
                      )}
                    </div>
                  </div>
                )}

                {tab === 'earnings' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Gross Job Value</p>
                        <p className="mt-1 font-mono text-xl font-bold text-[#0F2342] tabular-nums">{formatINR(totalGross)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Your Total Net Share</p>
                        <p className="mt-1 font-mono text-xl font-bold text-[#0F2342] tabular-nums">{formatINR(totalEarned)}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">Platform fee: {formatINR(totalPlatformFee)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Cash Comm. Owed / Paid Out</p>
                        <p className="mt-1 font-mono text-xl font-bold text-rose-700 tabular-nums">
                          {formatINR(summary?.outstandingCashLiability ?? 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Paid out: {formatINR(summary?.paidOutTotal ?? 0)} · Locked: {formatINR(summary?.lockedInRequests ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
                        <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                          <Wallet className="h-3.5 w-3.5" />
                          Available Withdrawable
                        </p>
                        <p className="mt-1 font-mono text-xl font-bold text-emerald-800 tabular-nums">{formatINR(availableBalance)}</p>
                        <p className="mt-0.5 text-[11px] text-emerald-700">
                          UPI Share: {formatINR(summary?.upiPlatformShare ?? 0)}
                        </p>
                      </div>
                    </div>

                    {/* Withdrawal Request Form */}
                    <form onSubmit={handleSubmitWithdrawRequest} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="font-display text-base font-bold text-[#0F2342]">Request Payout Withdrawal</h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Available balance equals unpaid verified UPI-platform earnings minus any outstanding cash commission liabilities and pending requests.
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-emerald-700">
                          Max eligible: {formatINR(availableBalance)}
                        </span>
                      </div>
                      {(summary?.outstandingCashLiability ?? 0) > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                          <span>
                            You currently owe <strong>{formatINR(summary!.outstandingCashLiability)}</strong> in platform commission from cash jobs. That liability is automatically offset from your withdrawable balance until collected by your city team.
                          </span>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹)</label>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, availableBalance)}
                            step="0.01"
                            required
                            disabled={availableBalance <= 0}
                            value={withdrawAmount}
                            onChange={(e) => setWithdrawAmount(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Transfer Method</label>
                          <select
                            value={withdrawMethod}
                            onChange={(e) => setWithdrawMethod(e.target.value as 'upi' | 'bank_transfer')}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          >
                            <option value="upi">UPI Transfer</option>
                            <option value="bank_transfer">Bank Transfer (IMPS/NEFT)</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Destination UPI ID / Bank Account</label>
                          <input
                            required
                            value={withdrawDest}
                            onChange={(e) => setWithdrawDest(e.target.value)}
                            placeholder="e.g. bikash@okicici or A/C ••••1234"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          value={withdrawNotes}
                          onChange={(e) => setWithdrawNotes(e.target.value)}
                          placeholder="Optional note for finance review..."
                          className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={availableBalance <= 0 || submittingWithdraw || !isApproved}
                          className="rounded-lg bg-[#EA580C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
                        >
                          {submittingWithdraw ? 'Submitting...' : 'Submit Withdrawal Request'}
                        </button>
                      </div>
                    </form>

                    {/* Payout Requests Table */}
                    <div className="space-y-3">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Your Payout Requests</h2>
                      {(finance?.payoutRequests || []).length === 0 ? (
                        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
                          No withdrawal requests submitted yet.
                        </p>
                      ) : (
                        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-xs text-slate-500">
                              <tr>
                                <th className="px-4 py-3 font-semibold">Date</th>
                                <th className="px-4 py-3 font-semibold">Amount</th>
                                <th className="px-4 py-3 font-semibold">Method &amp; Destination</th>
                                <th className="px-4 py-3 font-semibold">Status</th>
                                <th className="px-4 py-3 font-semibold">Reference / Remarks</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {finance!.payoutRequests.map((req) => (
                                <tr key={req.id}>
                                  <td className="px-4 py-3 font-mono text-xs">{formatDateShort(req.createdAt)}</td>
                                  <td className="px-4 py-3 font-mono font-bold text-[#0F2342] tabular-nums">{formatINR(req.requestedAmount)}</td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    <span className="uppercase font-semibold">{req.paymentMethod.replace('_', ' ')}</span> · {req.payoutDestination}
                                  </td>
                                  <td className="px-4 py-3"><StatusLabel status={req.status} /></td>
                                  <td className="px-4 py-3 text-xs">
                                    {req.paymentReference && <div className="font-mono text-[#0F2342]">Ref: {req.paymentReference}</div>}
                                    {req.adminRemarks && <div className="text-slate-500">{req.adminRemarks}</div>}
                                    {req.receiptUrl && (
                                      <button type="button" onClick={() => setPreviewUrl(req.receiptUrl)} className="text-[#EA580C] font-semibold hover:underline">
                                        View Receipt
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Cash Liabilities & Collections */}
                    {((finance?.cashLiabilities || []).length > 0 || (finance?.cashCollections || []).length > 0) && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                          <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                            Cash Jobs — Platform Commission Liabilities
                          </div>
                          <div className="divide-y divide-slate-100">
                            {(finance?.cashLiabilities || []).map((l) => (
                              <div key={l.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                                <div>
                                  <div className="font-mono font-semibold text-[#0F2342]">{l.bookingCode}</div>
                                  <div className="text-slate-500">
                                    Cash collected: {formatINR(l.grossCashReceived)} · Platform comm: {formatINR(l.platformCommissionDue)}
                                  </div>
                                </div>
                                <div className="text-right space-y-1">
                                  <StatusLabel status={l.status} />
                                  <div className="font-mono font-bold text-rose-700">Due: {formatINR(l.remainingDue)}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                          <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                            Confirmed Commission Collections
                          </div>
                          {(finance?.cashCollections || []).length === 0 ? (
                            <p className="p-4 text-xs text-slate-500">No cash collections recorded yet.</p>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {finance!.cashCollections.map((c) => (
                                <div key={c.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                                  <div>
                                    <div className="font-mono font-semibold text-[#0F2342]">{formatINR(c.amount)} · {c.receiptNumber}</div>
                                    <div className="text-slate-500">{formatDateShort(c.collectedAt)} · By {c.collectedByName}</div>
                                  </div>
                                  {c.receiptUrl && (
                                    <button type="button" onClick={() => setPreviewUrl(c.receiptUrl)} className="text-[#EA580C] font-semibold hover:underline">
                                      Receipt
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="space-y-3">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Job Earnings Breakdown</h2>
                      {earningsList.length === 0 ? (
                        <EmptyState
                          title="No earnings recorded yet"
                          description={
                            data.effectiveCommission
                              ? `Completed jobs automatically calculate your net payout using the active commission rule (${data.effectiveCommission.providerPercent}% provider / ${data.effectiveCommission.platformPercent}% platform — ${data.effectiveCommission.description}).`
                              : 'Completed jobs automatically calculate your net payout using the active platform commission rules.'
                          }
                        />
                      ) : (
                        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-xs text-slate-500">
                              <tr>
                                <th className="px-4 py-3 font-semibold">Booking</th>
                                <th className="px-4 py-3 font-semibold">Service &amp; Collection</th>
                                <th className="px-4 py-3 font-semibold">Gross</th>
                                <th className="px-4 py-3 font-semibold">Commission</th>
                                <th className="px-4 py-3 font-semibold">Net Earning</th>
                                <th className="px-4 py-3 font-semibold">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {earningsList.map((e) => (
                                <tr key={e.id}>
                                  <td className="px-4 py-3 font-mono text-xs">{e.bookingCode}</td>
                                  <td className="px-4 py-3">
                                    <div className="text-slate-800">{e.serviceName}</div>
                                    <div className="text-[11px] text-slate-500">
                                      {e.customerPaymentMode === 'cash_provider'
                                        ? 'Direct Cash (Comm. owed)'
                                        : e.customerPaymentMode === 'upi_platform'
                                          ? 'Verified UPI via Platform'
                                          : 'Awaiting Customer Settlement'}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 font-mono tabular-nums">{formatINR(e.grossAmount)}</td>
                                  <td className="px-4 py-3 font-mono tabular-nums text-slate-500">
                                    {formatINR(e.platformCommission)} ({e.platformPercent}%)
                                  </td>
                                  <td className="px-4 py-3 font-mono tabular-nums font-bold text-[#0F2342]">{formatINR(e.providerEarning)}</td>
                                  <td className="px-4 py-3">
                                    <div className="flex flex-col gap-1 items-start">
                                      <StatusLabel status={e.paymentStatus} />
                                      <span className="text-[10px] text-slate-500">{e.commissionStatus}</span>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Confirmed Payout History</h2>
                      {(finance?.payouts || data.payouts || []).length === 0 ? (
                        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
                          No payouts settled yet. Payouts appear here only after Super Admin settles your withdrawal with a verified UTR/receipt.
                        </p>
                      ) : (
                        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-xs text-slate-500">
                              <tr>
                                <th className="px-4 py-3 font-semibold">Date</th>
                                <th className="px-4 py-3 font-semibold">Method</th>
                                <th className="px-4 py-3 font-semibold">Reference</th>
                                <th className="px-4 py-3 font-semibold">Amount</th>
                                <th className="px-4 py-3 font-semibold">Confirmed By / Proof</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(finance?.payouts || data.payouts).map((po) => (
                                <tr key={po.id}>
                                  <td className="px-4 py-3 font-mono text-xs">{formatDateShort(po.paidAt)}</td>
                                  <td className="px-4 py-3 uppercase text-xs font-semibold text-slate-700">{po.paymentMethod.replace('_', ' ')}</td>
                                  <td className="px-4 py-3 font-mono text-xs text-[#0F2342]">{po.paymentReference}</td>
                                  <td className="px-4 py-3 font-mono font-bold text-emerald-700 tabular-nums">{formatINR(po.amount)}</td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    <div>{po.confirmedByName}</div>
                                    {po.receiptUrl && (
                                      <button type="button" onClick={() => setPreviewUrl(po.receiptUrl!)} className="text-[#EA580C] font-semibold hover:underline">
                                        View Receipt
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {tab === 'reviews' && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-5 flex items-center gap-4">
                      <div className="text-3xl font-display font-bold text-[#0F2342]">
                        {pp?.ratingAvg ? pp.ratingAvg.toFixed(1) : '—'}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#0F2342]">Customer Rating</p>
                        <p className="text-xs text-slate-500">{pp?.ratingCount || data.reviews?.length || 0} verified review(s)</p>
                      </div>
                    </div>
                    {(data.reviews || []).length === 0 ? (
                      <EmptyState title="No reviews yet" description="Completed jobs reviewed by customers will show up here." />
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {data.reviews.map((r) => (
                          <div key={`${r.bookingCode}-${r.createdAt}`} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#0F2342]">{r.customerName}</span>
                              <span className="font-mono font-bold text-[#EA580C]">★ {r.rating}/5</span>
                            </div>
                            <p className="text-xs text-slate-500">{r.serviceName} · {r.bookingCode}</p>
                            <p className="text-sm text-slate-700">{r.comment || 'Rated without comment.'}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'profile' && (
                  <form onSubmit={handleSaveProfile} className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <h2 className="font-display text-lg font-bold text-[#0F2342]">Provider Profile</h2>
                    <div className="text-xs text-slate-500 space-y-1">
                      <p>City: <strong className="text-[#0F2342]">{pp?.cityName || 'Unassigned'}</strong></p>
                      <p>ID Proof: {pp?.idProofType} (••••{pp?.idProofLast4}) · {pp?.experienceYears} yrs experience</p>
                      {(pp?.bankAccountLast4 || pp?.upiId) && (
                        <p>
                          Payout details: {pp?.bankAccountLast4 ? `Bank ••••${pp.bankAccountLast4} (${pp.ifscCode})` : ''}
                          {pp?.bankAccountLast4 && pp?.upiId ? ' · ' : ''}
                          {pp?.upiId ? `UPI ${pp.upiId}` : ''}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Business / Trade Name (Optional)</label>
                      <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Kalita Electricals & Plumbing" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Skill</label>
                      <input value={skill} onChange={(e) => setSkill(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Service Locality Summary</label>
                      <input value={area} onChange={(e) => setArea(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Bio</label>
                      <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <button type="submit" className="rounded-lg bg-[#0F2342] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]">
                      Save Changes
                    </button>
                  </form>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white min-h-16 pb-[env(safe-area-inset-bottom)]">
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
                tab === item.id ? 'text-[#EA580C]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label.split(' ')[0]}
            </button>
          );
        })}
      </nav>

      {/* Complete Job Modal (Mandatory Before & After Photos) */}
      <Modal open={Boolean(completingJob)} onClose={() => setCompletingJob(null)} title={`Complete ${completingJob?.bookingCode || ''}`}>
        <form onSubmit={handleCompleteJob} className="space-y-4">
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <strong>Mandatory Verification:</strong> Upload both a <strong>Before Work Photo</strong> and an <strong>After Work Photo</strong> before submitting completion.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Before Photo <span className="text-rose-600">*</span>
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 hover:bg-slate-100">
                <Upload className="h-4 w-4 mb-1" />
                {uploading === 'before' ? 'Uploading...' : beforeUrl ? 'Replace Before photo' : 'Upload Before'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && handlePhotoUpload('before', e.target.files[0])} />
              </label>
              {beforeUrl ? (
                <div className="aspect-[4/3] overflow-hidden rounded-lg border border-emerald-300"><SafeImage src={beforeUrl} alt="Before" /></div>
              ) : (
                <p className="text-[11px] text-rose-600 font-medium">Required before completion</p>
              )}
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                After Photo <span className="text-rose-600">*</span>
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 hover:bg-slate-100">
                <Upload className="h-4 w-4 mb-1" />
                {uploading === 'after' ? 'Uploading...' : afterUrl ? 'Replace After photo' : 'Upload After'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && handlePhotoUpload('after', e.target.files[0])} />
              </label>
              {afterUrl ? (
                <div className="aspect-[4/3] overflow-hidden rounded-lg border border-emerald-300"><SafeImage src={afterUrl} alt="After" /></div>
              ) : (
                <p className="text-[11px] text-rose-600 font-medium">Required before completion</p>
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Work Completion Notes</label>
            <textarea
              required
              rows={3}
              value={completionNotes}
              onChange={(e) => setCompletionNotes(e.target.value)}
              placeholder="Summarize work done, parts replaced, or follow-up needed..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={!beforeUrl || !afterUrl || uploading !== null}
            className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
          >
            {uploading ? 'Uploading Photo...' : !beforeUrl || !afterUrl ? 'Upload Before & After Photos to Complete' : 'Mark Completed'}
          </button>
        </form>
      </Modal>

      {/* Reject Job Modal */}
      <Modal open={Boolean(rejectingJob)} onClose={() => setRejectingJob(null)} title="Reject Job Assignment">
        <form onSubmit={handleReject} className="space-y-4">
          <textarea
            required
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Reason (e.g. out of area today, schedule conflict)..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="w-full rounded-lg bg-rose-600 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">
            Confirm Reject
          </button>
        </form>
      </Modal>

      {/* Image / Receipt Preview Modal */}
      <Modal open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title="Attachment Preview">
        {previewUrl && (
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
            <SafeImage src={previewUrl} alt="Attachment preview" className="max-h-[70vh] w-full object-contain" />
          </div>
        )}
      </Modal>
    </div>
  );
};
