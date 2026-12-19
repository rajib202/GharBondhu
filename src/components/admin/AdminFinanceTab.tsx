import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Eye,
  Percent,
  Upload,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type {
  FinanceDashboardOverview,
  PayoutMethod,
  PayoutRequestStatus,
  ProviderEarningRecord,
  ProviderPayoutRecord,
  ProviderPayoutRequestRecord,
  SafeUser,
} from '../../shared/types.ts';
import { apiFetch, formatDateShort, formatINR, uploadSinglePhoto } from '../../lib/api.ts';
import { EmptyState, Modal, SafeImage, StatusLabel } from '../ui/Primitives.tsx';

type FinanceSection = 'overview' | 'payouts' | 'cash' | 'managers';

export const AdminFinanceTab: React.FC<{
  isSuperAdmin: boolean;
  partners: SafeUser[];
  providerEarnings: ProviderEarningRecord[];
  providerPayouts: ProviderPayoutRecord[];
  onRefreshOverview: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({
  isSuperAdmin,
  partners,
  providerEarnings,
  providerPayouts,
  onRefreshOverview,
  onNotify,
  onError,
}) => {
  const [section, setSection] = useState<FinanceSection>('overview');
  const [finance, setFinance] = useState<FinanceDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Payout request action modal (Mark Paid requires ref + receiptUrl; Approve/Process/Reject/Fail take remarks)
  const [payoutActionTarget, setPayoutActionTarget] = useState<{
    req: ProviderPayoutRequestRecord;
    action: 'approve' | 'processing' | 'mark_paid' | 'reject' | 'fail';
  } | null>(null);
  const [prRef, setPrRef] = useState('');
  const [prReceiptUrl, setPrReceiptUrl] = useState('');
  const [prRemarks, setPrRemarks] = useState('');
  const [uploadingPrReceipt, setUploadingPrReceipt] = useState(false);

  // Cash Collection form
  const [ccProviderId, setCcProviderId] = useState('');
  const [ccAmount, setCcAmount] = useState('');
  const [ccMethod, setCcMethod] = useState<'cash' | 'upi' | 'bank_transfer'>('cash');
  const [ccReceiptNo, setCcReceiptNo] = useState('');
  const [ccReceiptUrl, setCcReceiptUrl] = useState('');
  const [ccNotes, setCcNotes] = useState('');
  const [uploadingCcReceipt, setUploadingCcReceipt] = useState(false);

  // Manager commission rate drafts
  const [cityRateDrafts, setCityRateDrafts] = useState<Record<number, string>>({});
  const [managerRateDrafts, setManagerRateDrafts] = useState<Record<number, string>>({});

  // Manager Commission Settlement form
  const [msCityAdminId, setMsCityAdminId] = useState('');
  const [msAmount, setMsAmount] = useState('');
  const [msMethod, setMsMethod] = useState<PayoutMethod>('bank_transfer');
  const [msRef, setMsRef] = useState('');
  const [msReceiptUrl, setMsReceiptUrl] = useState('');
  const [msNotes, setMsNotes] = useState('');
  const [uploadingMsReceipt, setUploadingMsReceipt] = useState(false);

  // Payout Request Status filter
  const [prStatusFilter, setPrStatusFilter] = useState<'All' | PayoutRequestStatus>('All');

  // Direct manual payout form (verified UPI earnings)
  const [manualProviderId, setManualProviderId] = useState('');
  const [manualEarningIds, setManualEarningIds] = useState<number[]>([]);
  const [manualMethod, setManualMethod] = useState<PayoutMethod>('upi');
  const [manualRef, setManualRef] = useState('');
  const [manualNotes, setManualNotes] = useState('');

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ finance: FinanceDashboardOverview }>('/api/admin/finance');
      setFinance(res.finance);
      const cDrafts: Record<number, string> = {};
      res.finance.cityManagerRates.forEach((c) => {
        cDrafts[c.cityId] = String(c.commissionPercent);
      });
      setCityRateDrafts(cDrafts);
      const mDrafts: Record<number, string> = {};
      res.finance.managerSummaries.forEach((m) => {
        mDrafts[m.cityAdminId] = m.configuredRate === null ? '' : String(m.configuredRate);
      });
      setManagerRateDrafts(mDrafts);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load financial dashboard.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  const handleUploadReceipt = async (
    target: 'pr' | 'cc' | 'ms',
    file: File
  ) => {
    if (target === 'pr') setUploadingPrReceipt(true);
    if (target === 'cc') setUploadingCcReceipt(true);
    if (target === 'ms') setUploadingMsReceipt(true);
    try {
      const url = await uploadSinglePhoto(file);
      if (target === 'pr') setPrReceiptUrl(url);
      if (target === 'cc') setCcReceiptUrl(url);
      if (target === 'ms') setMsReceiptUrl(url);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Receipt upload failed.');
    } finally {
      setUploadingPrReceipt(false);
      setUploadingCcReceipt(false);
      setUploadingMsReceipt(false);
    }
  };

  const handlePayoutActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutActionTarget) return;
    try {
      await apiFetch(`/api/admin/payout-requests/${payoutActionTarget.req.id}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action: payoutActionTarget.action,
          paymentReference: payoutActionTarget.action === 'mark_paid' ? prRef.trim() : undefined,
          receiptUrl: payoutActionTarget.action === 'mark_paid' ? prReceiptUrl.trim() : undefined,
          adminRemarks: prRemarks.trim(),
        }),
      });
      setPayoutActionTarget(null);
      setPrRef('');
      setPrReceiptUrl('');
      setPrRemarks('');
      onNotify('Payout request updated.');
      await loadFinance();
      onRefreshOverview();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Payout request action failed.');
    }
  };

  const handleRecordCashCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ccReceiptUrl) {
      onError('Please upload payment proof / receipt before confirming collection.');
      return;
    }
    try {
      await apiFetch('/api/admin/cash-collections', {
        method: 'POST',
        body: JSON.stringify({
          providerId: Number(ccProviderId),
          amount: Number(ccAmount),
          paymentMethod: ccMethod,
          receiptNumber: ccReceiptNo.trim(),
          receiptUrl: ccReceiptUrl.trim(),
          notes: ccNotes.trim(),
        }),
      });
      setCcAmount('');
      setCcReceiptNo('');
      setCcReceiptUrl('');
      setCcNotes('');
      onNotify('Cash commission collection confirmed & provider liability updated.');
      await loadFinance();
      onRefreshOverview();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not record cash collection.');
    }
  };

  const handleSaveCityManagerRate = async (cityId: number) => {
    try {
      await apiFetch(`/api/admin/manager-commission/city/${cityId}`, {
        method: 'PUT',
        body: JSON.stringify({ commissionPercent: Number(cityRateDrafts[cityId] ?? 0) }),
      });
      onNotify('City default Area Manager commission rate updated.');
      await loadFinance();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update city manager rate.');
    }
  };

  const handleSaveIndividualManagerRate = async (cityAdminId: number, clearToDefault: boolean) => {
    try {
      const val = clearToDefault ? null : Number(managerRateDrafts[cityAdminId] || 0);
      await apiFetch(`/api/admin/manager-commission/manager/${cityAdminId}`, {
        method: 'PUT',
        body: JSON.stringify({ commissionPercent: val }),
      });
      onNotify(clearToDefault ? 'Manager rate reset to City Default.' : 'Individual Area Manager rate saved.');
      await loadFinance();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update manager rate.');
    }
  };

  const handleRecordManagerSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msReceiptUrl) {
      onError('Upload payment proof / receipt to confirm Area Manager settlement.');
      return;
    }
    try {
      await apiFetch('/api/admin/manager-commission/settlements', {
        method: 'POST',
        body: JSON.stringify({
          cityAdminId: Number(msCityAdminId),
          amount: Number(msAmount),
          paymentMethod: msMethod,
          paymentReference: msRef.trim(),
          receiptUrl: msReceiptUrl.trim(),
          notes: msNotes.trim(),
        }),
      });
      setMsAmount('');
      setMsRef('');
      setMsReceiptUrl('');
      setMsNotes('');
      onNotify('Area Manager commission settlement recorded.');
      await loadFinance();
      onRefreshOverview();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Settlement failed.');
    }
  };

  const handleDirectManualPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/payouts', {
        method: 'POST',
        body: JSON.stringify({
          providerId: Number(manualProviderId),
          earningIds: manualEarningIds,
          paymentMethod: manualMethod,
          paymentReference: manualRef.trim(),
          notes: manualNotes.trim(),
        }),
      });
      setManualEarningIds([]);
      setManualRef('');
      setManualNotes('');
      onNotify('Manual payout settled.');
      await loadFinance();
      onRefreshOverview();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not record payout.');
    }
  };

  if (loading && !finance) {
    return <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }
  if (!finance) {
    return <EmptyState title="Finance overview unavailable" description="Refresh to retry loading finance reports." />;
  }

  const providersWithCashDue = finance.providerSummaries.filter((p) => p.outstandingCashLiability > 0);
  const filteredRequests = finance.payoutRequests.filter((r) => prStatusFilter === 'All' || r.status === prStatusFilter);
  const manualEligibleEarnings = providerEarnings.filter(
    (e) =>
      String(e.providerId) === manualProviderId &&
      e.paymentStatus === 'Pending' &&
      e.customerPaymentMode === 'upi_platform'
  );

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-200/70 p-1 w-fit">
        {([
          { id: 'overview', label: 'Finance Overview & Reports' },
          { id: 'payouts', label: `Provider Payouts (${finance.payoutRequests.filter((r) => ['Pending', 'Approved', 'Processing'].includes(r.status)).length})` },
          { id: 'cash', label: `Cash Commission Collections (${finance.cashLiabilities.filter((l) => l.status !== 'settled').length})` },
          { id: 'managers', label: isSuperAdmin ? 'Area Manager Commissions' : 'My Manager Commission' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
              section === item.id ? 'bg-white text-[#0F2342] shadow-sm' : 'text-slate-600 hover:text-[#0F2342]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* SECTION 1: OVERVIEW & REPORTS */}
      {section === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Completed Booking Value', value: formatINR(finance.totalCompletedBookingValue), tone: 'navy' },
              { label: 'Platform Commission (Total)', value: formatINR(finance.totalPlatformCommission), sub: `Settled: ${formatINR(finance.settledPlatformCommission)} · Unsettled: ${formatINR(finance.unsettledPlatformCommission)}`, tone: 'orange' },
              { label: 'Provider Earnings / Paid Out', value: `${formatINR(finance.totalProviderEarnings)}`, sub: `Paid Out: ${formatINR(finance.totalProviderPayouts)} · Locked Req: ${formatINR(finance.lockedPayoutRequests)}`, tone: 'navy' },
              { label: 'Pending Withdrawable Liabilities', value: formatINR(finance.pendingPayoutLiabilities), sub: `Cash Owed by Pros: ${formatINR(finance.outstandingCashCollection)}`, tone: 'emerald' },
              { label: 'Cash Commission Collected', value: formatINR(finance.totalCashCollected), tone: 'emerald' },
              { label: 'Outstanding Cash Commission', value: formatINR(finance.outstandingCashCollection), tone: finance.outstandingCashCollection > 0 ? 'rose' : 'navy' },
              { label: 'Manager Commission Earned', value: formatINR(finance.totalManagerCommissionEarned), sub: `Settled: ${formatINR(finance.totalManagerCommissionSettled)}`, tone: 'navy' },
              { label: 'Manager Commission Payable', value: formatINR(finance.remainingManagerCommissionPayable), tone: 'orange' },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">{card.label}</p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    card.tone === 'orange'
                      ? 'text-[#EA580C]'
                      : card.tone === 'emerald'
                        ? 'text-emerald-700'
                        : card.tone === 'rose'
                          ? 'text-rose-700'
                          : 'text-[#0F2342]'
                  }`}
                >
                  {card.value}
                </p>
                {card.sub && <p className="mt-1 text-[11px] text-slate-500">{card.sub}</p>}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                Monthly Financial Summary
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Month</th>
                    <th className="px-4 py-2.5 font-semibold">Jobs</th>
                    <th className="px-4 py-2.5 font-semibold">Gross</th>
                    <th className="px-4 py-2.5 font-semibold">Platform</th>
                    <th className="px-4 py-2.5 font-semibold">Payouts</th>
                    <th className="px-4 py-2.5 font-semibold">Cash Coll.</th>
                    <th className="px-4 py-2.5 font-semibold">Mgr Comm.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finance.monthlySummary.map((m) => (
                    <tr key={m.month}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0F2342]">{m.month}</td>
                      <td className="px-4 py-2.5 font-mono">{m.bookingsCount}</td>
                      <td className="px-4 py-2.5 font-mono">{formatINR(m.bookingValue)}</td>
                      <td className="px-4 py-2.5 font-mono text-[#EA580C]">{formatINR(m.platformCommission)}</td>
                      <td className="px-4 py-2.5 font-mono text-emerald-700">{formatINR(m.providerPayouts)}</td>
                      <td className="px-4 py-2.5 font-mono">{formatINR(m.cashCollected)}</td>
                      <td className="px-4 py-2.5 font-mono">{formatINR(m.managerCommission)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                Yearly Financial Summary
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Year</th>
                    <th className="px-4 py-2.5 font-semibold">Jobs</th>
                    <th className="px-4 py-2.5 font-semibold">Gross Value</th>
                    <th className="px-4 py-2.5 font-semibold">Platform</th>
                    <th className="px-4 py-2.5 font-semibold">Provider Share</th>
                    <th className="px-4 py-2.5 font-semibold">Cash Coll.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finance.yearlySummary.map((y) => (
                    <tr key={y.year}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0F2342]">{y.year}</td>
                      <td className="px-4 py-2.5 font-mono">{y.bookingsCount}</td>
                      <td className="px-4 py-2.5 font-mono">{formatINR(y.bookingValue)}</td>
                      <td className="px-4 py-2.5 font-mono text-[#EA580C]">{formatINR(y.platformCommission)}</td>
                      <td className="px-4 py-2.5 font-mono text-emerald-700">{formatINR(y.providerEarnings)}</td>
                      <td className="px-4 py-2.5 font-mono">{formatINR(y.cashCollected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
              Provider Balance Sheet Overview
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Provider</th>
                  <th className="px-4 py-3 font-semibold">Gross</th>
                  <th className="px-4 py-3 font-semibold">UPI Share</th>
                  <th className="px-4 py-3 font-semibold">Direct Cash Share</th>
                  <th className="px-4 py-3 font-semibold">Paid Out</th>
                  <th className="px-4 py-3 font-semibold">Cash Comm. Owed</th>
                  <th className="px-4 py-3 font-semibold">Locked Req.</th>
                  <th className="px-4 py-3 font-semibold">Available Withdrawable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {finance.providerSummaries.map((ps) => (
                  <tr key={ps.providerId}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F2342]">{ps.providerName}</div>
                      <div className="text-[11px] text-slate-500">{ps.cityName || '—'} · {ps.completedBookingsCount} jobs</div>
                    </td>
                    <td className="px-4 py-3 font-mono">{formatINR(ps.grossBookingValue)}</td>
                    <td className="px-4 py-3 font-mono">{formatINR(ps.upiPlatformShare)}</td>
                    <td className="px-4 py-3 font-mono">{formatINR(ps.cashCollectedDirectShare)}</td>
                    <td className="px-4 py-3 font-mono">{formatINR(ps.paidOutTotal)}</td>
                    <td className={`px-4 py-3 font-mono font-semibold ${ps.outstandingCashLiability > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                      {formatINR(ps.outstandingCashLiability)}
                    </td>
                    <td className="px-4 py-3 font-mono">{formatINR(ps.lockedInRequests)}</td>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-700">{formatINR(ps.availableBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 2: PROVIDER PAYOUT REQUESTS & PAYOUTS */}
      {section === 'payouts' && (
        <div className="space-y-6">
          {!isSuperAdmin && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
              Viewing provider payout requests and confirmed settlements in your assigned city. Only Super Admin can approve or disburse provider payouts.
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-bold text-[#0F2342] flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#EA580C]" /> Provider Payout Requests Queue
              </h3>
              <select
                value={prStatusFilter}
                onChange={(e) => setPrStatusFilter(e.target.value as 'All' | PayoutRequestStatus)}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs"
              >
                <option value="All">All Statuses</option>
                {(['Pending', 'Approved', 'Processing', 'Paid', 'Rejected', 'Failed'] as const).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            {filteredRequests.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No provider payout requests in this queue.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Provider &amp; City</th>
                    <th className="px-4 py-3 font-semibold">Requested</th>
                    <th className="px-4 py-3 font-semibold">Destination</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Reference / Proof</th>
                    {isSuperAdmin && <th className="px-4 py-3 font-semibold text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRequests.map((req) => (
                    <tr key={req.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0F2342]">{req.providerName}</div>
                        <div className="text-[11px] text-slate-500">{req.cityName || '—'} · {formatDateShort(req.createdAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-[#0F2342]">{formatINR(req.requestedAmount)}</div>
                        <div className="text-[10px] text-slate-500">Snapshot bal: {formatINR(req.availableSnapshot)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="uppercase font-semibold">{req.paymentMethod.replace('_', ' ')}</div>
                        <div className="font-mono text-[11px] text-slate-600">{req.payoutDestination}</div>
                      </td>
                      <td className="px-4 py-3"><StatusLabel status={req.status} /></td>
                      <td className="px-4 py-3">
                        {req.paymentReference && <div className="font-mono">{req.paymentReference}</div>}
                        {req.adminRemarks && <div className="text-slate-500">{req.adminRemarks}</div>}
                        {req.receiptUrl && (
                          <button type="button" onClick={() => setPreviewUrl(req.receiptUrl)} className="text-[#EA580C] font-semibold hover:underline">
                            View Receipt
                          </button>
                        )}
                      </td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          {req.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => setPayoutActionTarget({ req, action: 'approve' })}
                              className="rounded bg-[#0F2342] px-2.5 py-1 text-white font-semibold"
                            >
                              Approve
                            </button>
                          )}
                          {(req.status === 'Pending' || req.status === 'Approved') && (
                            <button
                              type="button"
                              onClick={() => setPayoutActionTarget({ req, action: 'processing' })}
                              className="rounded border border-slate-300 px-2 py-1 font-semibold text-slate-700"
                            >
                              Processing
                            </button>
                          )}
                          {['Pending', 'Approved', 'Processing'].includes(req.status) && (
                            <button
                              type="button"
                              onClick={() => setPayoutActionTarget({ req, action: 'mark_paid' })}
                              className="rounded bg-emerald-700 px-2.5 py-1 text-white font-semibold"
                            >
                              Mark Paid
                            </button>
                          )}
                          {(req.status === 'Pending' || req.status === 'Approved') && (
                            <button
                              type="button"
                              onClick={() => setPayoutActionTarget({ req, action: 'reject' })}
                              className="rounded border border-rose-200 px-2 py-1 font-semibold text-rose-700"
                            >
                              Reject
                            </button>
                          )}
                          {(req.status === 'Approved' || req.status === 'Processing') && (
                            <button
                              type="button"
                              onClick={() => setPayoutActionTarget({ req, action: 'fail' })}
                              className="rounded border border-amber-300 px-2 py-1 font-semibold text-amber-800"
                            >
                              Fail
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {isSuperAdmin && (
            <form onSubmit={handleDirectManualPayout} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F2342]">Direct Manual Provider Payout (UPI-Platform Earnings)</h3>
                <p className="text-xs text-slate-500">
                  Settles selected verified UPI-platform job earnings directly (subject to cash liability &amp; locked-request checks).
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  required
                  value={manualProviderId}
                  onChange={(e) => { setManualProviderId(e.target.value); setManualEarningIds([]); }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Select provider...</option>
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>{p.fullName} ({p.partnerProfile?.cityName || '—'})</option>
                  ))}
                </select>
                <select value={manualMethod} onChange={(e) => setManualMethod(e.target.value as PayoutMethod)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
                  <option value="upi">UPI Transfer</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash Handover</option>
                </select>
                <input
                  required
                  minLength={4}
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder="UTR / Transfer Ref / Receipt #"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              {manualProviderId && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                  {manualEligibleEarnings.length === 0 ? (
                    <p className="text-slate-500">No unsettled verified UPI-platform earnings for this provider.</p>
                  ) : (
                    manualEligibleEarnings.map((e) => (
                      <label key={e.id} className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={manualEarningIds.includes(e.id)}
                            onChange={(ev) =>
                              setManualEarningIds((prev) => ev.target.checked ? [...prev, e.id] : prev.filter((id) => id !== e.id))
                            }
                          />
                          <span className="font-mono">{e.bookingCode}</span>
                          <span>{e.serviceName}</span>
                        </span>
                        <span className="font-mono font-bold text-[#0F2342]">{formatINR(e.providerEarning)}</span>
                      </label>
                    ))
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-3">
                <input
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Optional settlement note"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={manualEarningIds.length === 0}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  Confirm Direct Payout
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
              Confirmed Provider Payouts History ({providerPayouts.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Provider</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {providerPayouts.map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-3 font-mono">{formatDateShort(po.paidAt)}</td>
                    <td className="px-4 py-3 font-semibold text-[#0F2342]">{po.providerName}</td>
                    <td className="px-4 py-3 uppercase">{po.paymentMethod.replace('_', ' ')}</td>
                    <td className="px-4 py-3 font-mono">{po.paymentReference}</td>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-700">{formatINR(po.amount)}</td>
                    <td className="px-4 py-3">
                      {po.receiptUrl ? (
                        <button type="button" onClick={() => setPreviewUrl(po.receiptUrl!)} className="text-[#EA580C] font-semibold hover:underline">
                          Receipt
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 3: CASH COMMISSION COLLECTIONS */}
      {section === 'cash' && (
        <div className="space-y-6">
          <form onSubmit={handleRecordCashCollection} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F2342] flex items-center gap-2">
                  <Banknote className="h-4 w-4 text-[#EA580C]" /> Record Provider Cash Commission Collection
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  When customers pay cash directly to providers, providers owe GharBondhu only its platform commission. Settling settles platform fee status and accrues eligible Area Manager commission.
                </p>
              </div>
            </div>

            {providersWithCashDue.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" /> All providers in scope have zero outstanding cash commission liabilities.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <select
                    required
                    value={ccProviderId}
                    onChange={(e) => {
                      setCcProviderId(e.target.value);
                      const found = providersWithCashDue.find((p) => String(p.providerId) === e.target.value);
                      if (found) setCcAmount(String(found.outstandingCashLiability));
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Select provider owing commission...</option>
                    {providersWithCashDue.map((p) => (
                      <option key={p.providerId} value={p.providerId}>
                        {p.providerName} — Owes {formatINR(p.outstandingCashLiability)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={ccAmount}
                    onChange={(e) => setCcAmount(e.target.value)}
                    placeholder="Amount Collected (₹)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                  <select value={ccMethod} onChange={(e) => setCcMethod(e.target.value as 'cash' | 'upi' | 'bank_transfer')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
                    <option value="cash">Cash Collected</option>
                    <option value="upi">UPI Settlement</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                  <input
                    required
                    minLength={3}
                    value={ccReceiptNo}
                    onChange={(e) => setCcReceiptNo(e.target.value)}
                    placeholder="Receipt / UTR Number *"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#0F2342] hover:bg-slate-100">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingCcReceipt ? 'Uploading...' : ccReceiptUrl ? 'Replace Receipt Proof' : 'Upload Payment Receipt *'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handleUploadReceipt('cc', e.target.files[0])}
                    />
                  </label>
                  {ccReceiptUrl && (
                    <button type="button" onClick={() => setPreviewUrl(ccReceiptUrl)} className="text-xs font-semibold text-emerald-700 hover:underline">
                      Receipt attached (Preview)
                    </button>
                  )}
                  <input
                    value={ccNotes}
                    onChange={(e) => setCcNotes(e.target.value)}
                    placeholder="Collection remarks (optional)"
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!ccReceiptUrl || uploadingCcReceipt}
                    className="rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
                  >
                    Confirm Cash Collection
                  </button>
                </div>
              </>
            )}
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                Provider Cash Commission Liabilities ({finance.cashLiabilities.length})
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Booking / Provider</th>
                    <th className="px-4 py-2.5 font-semibold">Gross Cash</th>
                    <th className="px-4 py-2.5 font-semibold">Comm. Due</th>
                    <th className="px-4 py-2.5 font-semibold">Remaining</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finance.cashLiabilities.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-semibold text-[#0F2342]">{l.bookingCode}</div>
                        <div className="text-[11px] text-slate-500">{l.providerName}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono">{formatINR(l.grossCashReceived)}</td>
                      <td className="px-4 py-2.5 font-mono">{formatINR(l.platformCommissionDue)}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-rose-700">{formatINR(l.remainingDue)}</td>
                      <td className="px-4 py-2.5"><StatusLabel status={l.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                Confirmed Collections History ({finance.cashCollections.length})
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Date / Receipt</th>
                    <th className="px-4 py-2.5 font-semibold">Provider</th>
                    <th className="px-4 py-2.5 font-semibold">Collected By</th>
                    <th className="px-4 py-2.5 font-semibold">Amount</th>
                    <th className="px-4 py-2.5 font-semibold">Proof</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finance.cashCollections.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-semibold text-[#0F2342]">{c.receiptNumber}</div>
                        <div className="text-[11px] text-slate-500">{formatDateShort(c.collectedAt)}</div>
                      </td>
                      <td className="px-4 py-2.5">{c.providerName}</td>
                      <td className="px-4 py-2.5 text-slate-600">{c.collectedByName}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{formatINR(c.amount)}</td>
                      <td className="px-4 py-2.5">
                        <button type="button" onClick={() => setPreviewUrl(c.receiptUrl)} className="inline-flex items-center gap-1 text-[#EA580C] font-semibold hover:underline">
                          <Eye className="h-3 w-3" /> Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: AREA MANAGER COMMISSIONS & SETTLEMENTS */}
      {section === 'managers' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
            <strong>Commission Rule:</strong> Area Manager commissions default to <strong>0%</strong> until configured by Super Admin, calculate strictly on <strong>settled/collected platform commission</strong> (never gross booking value), and settle independently of provider collections.
          </div>

          {isSuperAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#0F2342] flex items-center gap-2">
                  <Percent className="h-4 w-4 text-[#EA580C]" /> City Default Manager Commission Rates
                </h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {finance.cityManagerRates.map((cr) => (
                    <div key={cr.cityId} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="font-semibold text-[#0F2342]">{cr.cityName}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={50}
                          step="0.5"
                          value={cityRateDrafts[cr.cityId] ?? String(cr.commissionPercent)}
                          onChange={(e) => setCityRateDrafts((prev) => ({ ...prev, [cr.cityId]: e.target.value }))}
                          className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                        />
                        <span className="text-slate-500">%</span>
                        <button
                          type="button"
                          onClick={() => handleSaveCityManagerRate(cr.cityId)}
                          className="rounded bg-[#0F2342] px-3 py-1 font-semibold text-white hover:bg-[#17325C]"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form onSubmit={handleRecordManagerSettlement} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#0F2342] flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#EA580C]" /> Record Area Manager Commission Settlement
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <select
                    required
                    value={msCityAdminId}
                    onChange={(e) => {
                      setMsCityAdminId(e.target.value);
                      const found = finance.managerSummaries.find((m) => String(m.cityAdminId) === e.target.value);
                      if (found && found.remainingPayable > 0) setMsAmount(String(found.remainingPayable));
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="">Select Area Manager...</option>
                    {finance.managerSummaries.map((m) => (
                      <option key={m.cityAdminId} value={m.cityAdminId}>
                        {m.managerName} ({m.cityName}) — Payable {formatINR(m.remainingPayable)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={msAmount}
                    onChange={(e) => setMsAmount(e.target.value)}
                    placeholder="Settlement Amount (₹)"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                  <select value={msMethod} onChange={(e) => setMsMethod(e.target.value as PayoutMethod)} className="rounded-lg border border-slate-300 px-3 py-2">
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="upi">UPI Transfer</option>
                    <option value="cash">Cash</option>
                  </select>
                  <input
                    required
                    minLength={4}
                    value={msRef}
                    onChange={(e) => setMsRef(e.target.value)}
                    placeholder="Payment Reference / UTR *"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-[#0F2342]">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingMsReceipt ? 'Uploading...' : msReceiptUrl ? 'Replace Proof' : 'Upload Receipt *'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && handleUploadReceipt('ms', e.target.files[0])} />
                  </label>
                  {msReceiptUrl && (
                    <button type="button" onClick={() => setPreviewUrl(msReceiptUrl)} className="text-emerald-700 font-semibold hover:underline">
                      Receipt Attached
                    </button>
                  )}
                  <input
                    value={msNotes}
                    onChange={(e) => setMsNotes(e.target.value)}
                    placeholder="Notes (optional)"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!msReceiptUrl || uploadingMsReceipt}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  Confirm Manager Settlement
                </button>
              </form>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
              {isSuperAdmin ? 'All Area Managers — Rates & Commission Balances' : 'Your Area Manager Commission Summary'}
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Manager / City</th>
                  <th className="px-4 py-3 font-semibold">Rate (% of Platform Comm.)</th>
                  <th className="px-4 py-3 font-semibold">Total Earned</th>
                  <th className="px-4 py-3 font-semibold">Settled</th>
                  <th className="px-4 py-3 font-semibold">Remaining Payable</th>
                  {isSuperAdmin && <th className="px-4 py-3 font-semibold text-right">Individual Override</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {finance.managerSummaries.map((m) => (
                  <tr key={m.cityAdminId}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F2342]">{m.managerName}</div>
                      <div className="text-[11px] text-slate-500">{m.cityName} · {m.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-[#0F2342]">{m.effectiveRate}%</div>
                      <div className="text-[10px] text-slate-500">
                        {m.configuredRate !== null ? `Override (City default ${m.cityDefaultRate}%)` : `City default (${m.cityDefaultRate}%)`}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono">{formatINR(m.totalEarned)}</td>
                    <td className="px-4 py-3 font-mono text-emerald-700">{formatINR(m.totalSettled)}</td>
                    <td className="px-4 py-3 font-mono font-bold text-[#EA580C]">{formatINR(m.remainingPayable)}</td>
                    {isSuperAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            step="0.5"
                            placeholder={`${m.cityDefaultRate}%`}
                            value={managerRateDrafts[m.cityAdminId] ?? ''}
                            onChange={(e) => setManagerRateDrafts((prev) => ({ ...prev, [m.cityAdminId]: e.target.value }))}
                            className="w-16 rounded border border-slate-300 px-2 py-1 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveIndividualManagerRate(m.cityAdminId, false)}
                            className="rounded bg-[#0F2342] px-2.5 py-1 text-white font-semibold"
                          >
                            Set
                          </button>
                          {m.configuredRate !== null && (
                            <button
                              type="button"
                              onClick={() => handleSaveIndividualManagerRate(m.cityAdminId, true)}
                              className="rounded border border-slate-300 px-2 py-1 text-slate-600"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                Manager Booking-Level Commission Ledger ({finance.managerLedger.length})
              </div>
              {finance.managerLedger.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No manager commission accruals yet (requires rate &gt; 0% and settled platform fee).</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Month / Booking</th>
                      <th className="px-4 py-2.5 font-semibold">Platform Comm. Base</th>
                      <th className="px-4 py-2.5 font-semibold">Mgr Share</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {finance.managerLedger.map((ml) => (
                      <tr key={ml.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-mono font-semibold text-[#0F2342]">{ml.bookingCode} · {ml.ledgerMonth}</div>
                          <div className="text-[11px] text-slate-500">{ml.managerName} ({ml.cityName})</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono">{formatINR(ml.platformCommissionBase)} ({ml.managerPercent}%)</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-[#0F2342]">{formatINR(ml.managerCommission)}</td>
                        <td className="px-4 py-2.5"><StatusLabel status={ml.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                Manager Settlements History ({finance.managerSettlements.length})
              </div>
              {finance.managerSettlements.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No manager settlements recorded yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Date / Manager</th>
                      <th className="px-4 py-2.5 font-semibold">Reference</th>
                      <th className="px-4 py-2.5 font-semibold">Amount</th>
                      <th className="px-4 py-2.5 font-semibold">Proof</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {finance.managerSettlements.map((ms) => (
                      <tr key={ms.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-[#0F2342]">{ms.managerName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{formatDateShort(ms.settledAt)} · {ms.paymentMethod}</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono">{ms.paymentReference}</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{formatINR(ms.amount)}</td>
                        <td className="px-4 py-2.5">
                          <button type="button" onClick={() => setPreviewUrl(ms.receiptUrl)} className="text-[#EA580C] font-semibold hover:underline">
                            Receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Payout Request Action Modal */}
      <Modal
        open={Boolean(payoutActionTarget)}
        onClose={() => setPayoutActionTarget(null)}
        title={
          payoutActionTarget
            ? `${payoutActionTarget.action === 'mark_paid' ? 'Confirm Paid & Upload Proof' : `Update Payout Request (${payoutActionTarget.action.toUpperCase()})`}`
            : 'Update Payout Request'
        }
      >
        {payoutActionTarget && (
          <form onSubmit={handlePayoutActionSubmit} className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="font-semibold text-[#0F2342]">
                {payoutActionTarget.req.providerName} — {formatINR(payoutActionTarget.req.requestedAmount)}
              </div>
              <div className="font-mono text-slate-600">
                {payoutActionTarget.req.paymentMethod.toUpperCase()} · {payoutActionTarget.req.payoutDestination}
              </div>
              {payoutActionTarget.req.currentAvailableBalance !== undefined && (
                <div className="text-slate-600">
                  Live Remaining Eligible Balance: <strong>{formatINR(payoutActionTarget.req.currentAvailableBalance)}</strong>
                </div>
              )}
            </div>

            {payoutActionTarget.action === 'mark_paid' && (
              <>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Marking a payout <strong>Paid</strong> requires both a confirmed bank/UPI transaction reference and an uploaded receipt screenshot.
                  </span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Payment Reference / UTR <span className="text-rose-600">*</span>
                  </label>
                  <input
                    required
                    minLength={4}
                    value={prRef}
                    onChange={(e) => setPrRef(e.target.value)}
                    placeholder="e.g. UTR-50492019384"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700">
                    Uploaded Transfer Receipt <span className="text-rose-600">*</span>
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 font-semibold text-[#0F2342] hover:bg-slate-100">
                    <Upload className="h-4 w-4" />
                    {uploadingPrReceipt ? 'Uploading receipt...' : prReceiptUrl ? 'Replace Receipt Image' : 'Upload Payment Receipt Screenshot'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handleUploadReceipt('pr', e.target.files[0])}
                    />
                  </label>
                  {prReceiptUrl && (
                    <div className="aspect-[16/9] max-h-44 overflow-hidden rounded-lg border border-emerald-300">
                      <SafeImage src={prReceiptUrl} alt="Payout receipt preview" className="w-full h-full object-contain bg-slate-50" />
                    </div>
                  )}
                </div>
              </>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Admin Remarks</label>
              <textarea
                rows={2}
                value={prRemarks}
                onChange={(e) => setPrRemarks(e.target.value)}
                placeholder="Optional audit remarks..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={payoutActionTarget.action === 'mark_paid' && (!prReceiptUrl || uploadingPrReceipt || prRef.trim().length < 4)}
              className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
            >
              {payoutActionTarget.action === 'mark_paid' ? 'Confirm Paid & Record Payout' : 'Save Decision'}
            </button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title="Payment Receipt Preview" maxWidth="max-w-3xl">
        {previewUrl && (
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
            <SafeImage src={previewUrl} alt="Receipt preview" className="max-h-[75vh] w-full object-contain" />
          </div>
        )}
      </Modal>
    </div>
  );
};
