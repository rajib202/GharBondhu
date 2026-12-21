import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { isNativeApp, openExternalUrl, resolveAssetUrl } from '../../lib/native.ts';
import type {
  CancellationPolicyRule,
  CityRecord,
  CouponRecord,
  CustomerCancellationLiabilityRecord,
  DiscountFundedBy,
  NoShowReportRecord,
  PaymentPolicyRule,
  ProviderDocumentRecord,
  RefundDisputeRecord,
  RefundLedgerEntryRecord,
  ServiceRecord,
} from '../../shared/types.ts';
import {
  Button,
  ErrorBanner,
  FormField,
  Modal,
  NoticeBanner,
  StatusLabel,
  SurfaceCard,
  inputClassName,
  selectClassName,
  textareaClassName,
} from '../ui/index.ts';

interface Props {
  isSuperAdmin: boolean;
  cities?: CityRecord[];
  services?: ServiceRecord[];
}

type SubTab =
  | 'disputes'
  | 'liabilities'
  | 'policies'
  | 'payment_policies'
  | 'noshows'
  | 'docs'
  | 'coupons'
  | 'deletions';

export function AdminPhase3Panel({ isSuperAdmin, cities = [], services = [] }: Props) {
  const [subTab, setSubTab] = useState<SubTab>('disputes');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [policies, setPolicies] = useState<CancellationPolicyRule[]>([]);
  const [paymentPolicies, setPaymentPolicies] = useState<PaymentPolicyRule[]>([]);
  const [liabilities, setLiabilities] = useState<CustomerCancellationLiabilityRecord[]>([]);
  const [noShows, setNoShows] = useState<NoShowReportRecord[]>([]);
  const [disputes, setDisputes] = useState<RefundDisputeRecord[]>([]);
  const [ledger, setLedger] = useState<RefundLedgerEntryRecord[]>([]);
  const [docs, setDocs] = useState<ProviderDocumentRecord[]>([]);
  const [docNotifs, setDocNotifs] = useState<
    Array<{
      id: number;
      documentId: number;
      documentLabel?: string;
      providerName?: string;
      milestone: string;
      targetExpiryDate: string;
      channel: string;
      status: string;
      detail: string | null;
      attemptedAt: string;
    }>
  >([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [deletions, setDeletions] = useState<
    Array<{ id: number; userId: number; role: string; reason: string; status: string; requestedAt: string }>
  >([]);

  // New coupon form
  const [cCode, setCCode] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cType, setCType] = useState<'flat' | 'percent'>('flat');
  const [cValue, setCValue] = useState('100');
  const [cFunded, setCFunded] = useState<DiscountFundedBy>('platform');
  const [cShare, setCShare] = useState('100');

  // Waive liability modal
  const [waiveTarget, setWaiveTarget] = useState<CustomerCancellationLiabilityRecord | null>(null);
  const [waiverReason, setWaiverReason] = useState('');

  // Cancellation Policy modal (create or edit)
  const [editingCancelPolicy, setEditingCancelPolicy] = useState<Partial<CancellationPolicyRule> | null>(null);

  // Payment Policy modal (create or edit)
  const [editingPayPolicy, setEditingPayPolicy] = useState<Partial<PaymentPolicyRule> | null>(null);

  const loadAll = async () => {
    setError('');
    try {
      const [pRes, nRes, dRes, lRes, docRes, cRes, dnRes, liabRes] = await Promise.all([
        apiFetch<{ rules: CancellationPolicyRule[] }>('/api/cancellation-policies'),
        apiFetch<{ reports: NoShowReportRecord[] }>('/api/no-shows'),
        apiFetch<{ disputes: RefundDisputeRecord[] }>('/api/disputes'),
        apiFetch<{ entries: RefundLedgerEntryRecord[] }>('/api/admin/refund-ledger'),
        apiFetch<{ documents: ProviderDocumentRecord[] }>('/api/provider-documents'),
        apiFetch<{ coupons: CouponRecord[] }>('/api/coupons'),
        apiFetch<{ notifications: typeof docNotifs }>('/api/admin/provider-documents/notifications'),
        apiFetch<{ liabilities: CustomerCancellationLiabilityRecord[] }>('/api/cancellation-liabilities'),
      ]);
      setPolicies(pRes.rules || []);
      setNoShows(nRes.reports || []);
      setDisputes(dRes.disputes || []);
      setLedger(lRes.entries || []);
      setDocs(docRes.documents || []);
      setCoupons(cRes.coupons || []);
      setDocNotifs(dnRes.notifications || []);
      setLiabilities(liabRes.liabilities || []);

      if (isSuperAdmin) {
        const [delRes, ppRes] = await Promise.all([
          apiFetch<{ requests: typeof deletions }>('/api/admin/account-deletions'),
          apiFetch<{ rules: PaymentPolicyRule[] }>('/api/admin/payment-policies'),
        ]);
        setDeletions(delRes.requests || []);
        setPaymentPolicies(ppRes.rules || []);
      }
    } catch {
      setError('Failed to load operations console.');
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin]);

  const decideDispute = async (d: RefundDisputeRecord, status: 'approved_full' | 'rejected') => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/disputes/${d.id}/decide`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          approvedAmount: status === 'approved_full' ? d.requestedAmount : 0,
          commissionAdjustment: 0,
          providerWalletAdjustment: 0,
          resolutionNotes: status === 'approved_full' ? 'Approved via Operations Console.' : 'Rejected after review.',
        }),
      });
      setNotice(`Dispute #${d.id} updated (${status}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed.');
    } finally {
      setBusy(false);
    }
  };

  const reviewNoShow = async (r: NoShowReportRecord, status: 'confirmed' | 'dismissed') => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/no-shows/${r.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          consequenceType: status === 'confirmed' ? 'warning' : 'none',
          penaltyAmount: 0,
          adminNotes: status === 'confirmed' ? 'Confirmed by admin.' : 'Dismissed after review.',
        }),
      });
      setNotice(`No-show #${r.id} marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const reviewDoc = async (doc: ProviderDocumentRecord, status: 'verified' | 'rejected' | 'expired') => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/provider-documents/${doc.id}/review`, {
        method: 'PUT',
        body: JSON.stringify({ status, remarks: `Marked ${status} by admin.` }),
      });
      setNotice(`Document #${doc.id} marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document update failed.');
    } finally {
      setBusy(false);
    }
  };

  const runExpirySweep = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await apiFetch<{
        result: {
          scannedDocuments: number;
          sent: number;
          skippedDuplicate: number;
          skippedUnconfigured: number;
          skippedOptedOut: number;
          failed: number;
        };
      }>('/api/admin/provider-documents/run-expiry-sweep', {
        method: 'POST',
        body: '{}',
      });
      const r = data.result;
      setNotice(
        `Scanned ${r.scannedDocuments} doc(s): ${r.sent} sent in-app, ${r.skippedDuplicate} duplicate skipped, ${r.skippedUnconfigured} unconfigured channel skipped, ${r.skippedOptedOut} opted out, ${r.failed} failed.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sweep failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const now = new Date();
      const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const data = await apiFetch<{ coupon: CouponRecord }>('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: cCode,
          title: cTitle,
          discountType: cType,
          discountValue: Number(cValue),
          discountFundedBy: cFunded,
          platformSharePercent: cFunded === 'platform' ? 100 : cFunded === 'provider' ? 0 : Number(cShare),
          validFrom: now.toISOString(),
          validUntil: nextMonth.toISOString(),
        }),
      });
      setCCode('');
      setCTitle('');
      setNotice(`Coupon ${data.coupon.code} created.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coupon creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleWaiveLiability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waiveTarget) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/cancellation-liabilities/${waiveTarget.id}/waive`, {
        method: 'POST',
        body: JSON.stringify({ waiverReason: waiverReason.trim() }),
      });
      setNotice(`Liability #${waiveTarget.id} waived.`);
      setWaiveTarget(null);
      setWaiverReason('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Waive failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCancelPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCancelPolicy) return;
    setBusy(true);
    setError('');
    try {
      const payload = {
        ruleKey: editingCancelPolicy.ruleKey || `RULE_${Date.now()}`,
        name: editingCancelPolicy.name || 'Custom Policy',
        appliesToStatus: editingCancelPolicy.appliesToStatus || 'Accepted',
        cityId: editingCancelPolicy.cityId || null,
        serviceId: editingCancelPolicy.serviceId || null,
        minHoursBefore: Number(editingCancelPolicy.minHoursBefore ?? 0),
        freeWindowHours: Number(editingCancelPolicy.freeWindowHours ?? 6),
        feeType: editingCancelPolicy.feeType || 'percent',
        feePercent: Number(editingCancelPolicy.feePercent ?? 0),
        flatFee: Number(editingCancelPolicy.flatFee ?? 0),
        refundPercent: Number(editingCancelPolicy.refundPercent ?? 100),
        providerCompensationPercent: Number(editingCancelPolicy.providerCompensationPercent ?? 0),
        maxReschedulesPerBooking: Number(editingCancelPolicy.maxReschedulesPerBooking ?? 2),
        rescheduleFreeHoursBefore: Number(editingCancelPolicy.rescheduleFreeHoursBefore ?? 4),
        rescheduleFee: Number(editingCancelPolicy.rescheduleFee ?? 0),
        description: editingCancelPolicy.description || '',
        isActive: editingCancelPolicy.isActive ?? true,
        priority: Number(editingCancelPolicy.priority ?? 10),
      };
      if (editingCancelPolicy.id) {
        await apiFetch(`/api/admin/cancellation-policies/${editingCancelPolicy.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Cancellation policy #${editingCancelPolicy.id} updated.`);
      } else {
        await apiFetch('/api/admin/cancellation-policies', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice('Cancellation policy created.');
      }
      setEditingCancelPolicy(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save cancellation policy.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePaymentPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayPolicy) return;
    setBusy(true);
    setError('');
    try {
      const payload = {
        name: editingPayPolicy.name || 'Standard Payment Policy',
        cityId: editingPayPolicy.cityId || null,
        serviceId: editingPayPolicy.serviceId || null,
        advanceType: editingPayPolicy.advanceType || 'none',
        advanceValue: Number(editingPayPolicy.advanceValue ?? 0),
        advanceCompulsory: Boolean(editingPayPolicy.advanceCompulsory),
        payOnSiteAllowed: editingPayPolicy.payOnSiteAllowed ?? true,
        upiManualAllowed: editingPayPolicy.upiManualAllowed ?? true,
        onlineAllowed: Boolean(editingPayPolicy.onlineAllowed),
        platformFeeFlat: Number(editingPayPolicy.platformFeeFlat ?? 0),
        platformFeePercent: Number(editingPayPolicy.platformFeePercent ?? 0),
        description: editingPayPolicy.description || '',
        isActive: editingPayPolicy.isActive ?? true,
        priority: Number(editingPayPolicy.priority ?? 10),
      };
      if (editingPayPolicy.id) {
        await apiFetch(`/api/admin/payment-policies/${editingPayPolicy.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Payment policy #${editingPayPolicy.id} updated.`);
      } else {
        await apiFetch('/api/admin/payment-policies', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice('Payment policy created.');
      }
      setEditingPayPolicy(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payment policy.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePaymentPolicy = async (id: number) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/payment-policies/${id}`, { method: 'DELETE', body: '{}' });
      setNotice(`Payment policy #${id} removed.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete payment policy.');
    } finally {
      setBusy(false);
    }
  };

  const unpaidLiabilitiesCount = liabilities.filter((l) => l.status === 'outstanding' || l.status === 'invoiced').length;

  const nav: Array<{ id: SubTab; label: string }> = [
    { id: 'disputes', label: `Disputes & Ledger (${disputes.length})` },
    { id: 'liabilities', label: `Cancellation Fees (${unpaidLiabilitiesCount})` },
    { id: 'policies', label: 'Cancellation Policies' },
    ...(isSuperAdmin ? [{ id: 'payment_policies' as SubTab, label: `Payment Policies (${paymentPolicies.length})` }] : []),
    { id: 'noshows', label: `No-Shows (${noShows.length})` },
    { id: 'docs', label: `Provider Docs (${docs.length})` },
    { id: 'coupons', label: `Coupons (${coupons.length})` },
    ...(isSuperAdmin ? [{ id: 'deletions' as SubTab, label: `Account Deletions (${deletions.length})` }] : []),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {nav.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              subTab === t.id ? 'bg-[#0F2342] text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} />}
      {notice && <NoticeBanner tone="success">{notice}</NoticeBanner>}

      {subTab === 'disputes' && (
        <div className="space-y-4">
          <SurfaceCard className="p-4 space-y-3">
            <h3 className="font-display text-base font-bold text-[#0F2342]">Refund & Dispute Queue</h3>
            {disputes.length === 0 ? <p className="text-sm text-slate-500">No disputes filed yet.</p> : disputes.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0F2342]">#{d.id} · Booking {d.bookingCode || d.bookingId} · {d.disputeType}</p>
                  <p className="text-slate-600">{d.reason}</p>
                  <p className="mt-0.5 text-slate-700">Requested: ₹{d.requestedAmount} · Status: <strong>{d.status}</strong></p>
                </div>
                {['open', 'under_review'].includes(d.status) && (
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => decideDispute(d, 'approved_full')}>Approve Full</Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => decideDispute(d, 'rejected')}>Reject</Button>
                  </div>
                )}
              </div>
            ))}
          </SurfaceCard>
          <SurfaceCard className="p-4 space-y-2">
            <h3 className="font-display text-base font-bold text-[#0F2342]">Immutable Refund Ledger</h3>
            {ledger.length === 0 ? <p className="text-sm text-slate-500">No ledger entries recorded yet.</p> : ledger.map((e) => (
              <div key={e.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2 text-xs">
                <span><strong>{e.entryType}</strong> · Booking #{e.bookingId} · {e.referenceNote}</span>
                <span className="font-semibold text-[#0F2342]">{e.direction === 'credit' ? '+' : '-'}₹{e.amount}</span>
              </div>
            ))}
          </SurfaceCard>
        </div>
      )}

      {subTab === 'liabilities' && (
        <SurfaceCard className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#0F2342]">Customer Cancellation Fee Liabilities</h3>
              <p className="text-xs text-slate-500">
                Unpaid cancellation fees owed when confirmed pay-on-site bookings are cancelled late. Super Admin and matching City Admins can waive valid exceptions.
              </p>
            </div>
          </div>
          {liabilities.length === 0 ? (
            <p className="text-sm text-slate-500">No cancellation liabilities recorded.</p>
          ) : (
            <div className="space-y-2">
              {liabilities.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F2342]">
                      #{l.id} · {l.bookingCode || `Booking #${l.bookingId}`} · {l.customerName || `Customer #${l.customerId}`}
                    </p>
                    <p className="text-slate-600">
                      Amount: <strong className="font-mono">₹{l.amount}</strong>
                      {l.cityName ? ` · ${l.cityName}` : ''}
                      {l.waiverReason ? ` · Waived: ${l.waiverReason}` : ''}
                      {l.paymentReference ? ` · Ref: ${l.paymentReference}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusLabel status={l.status === 'outstanding' || l.status === 'invoiced' ? 'Pending' : l.status === 'paid' ? 'Paid' : 'Waived'} />
                    {(l.status === 'outstanding' || l.status === 'invoiced') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => {
                          setWaiveTarget(l);
                          setWaiverReason('');
                        }}
                      >
                        Waive Fee
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      )}

      {subTab === 'noshows' && (
        <SurfaceCard className="p-4 space-y-3">
          <h3 className="font-display text-base font-bold text-[#0F2342]">No-Show Reports</h3>
          {noShows.length === 0 ? <p className="text-sm text-slate-500">No no-show reports filed.</p> : noShows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <p className="font-semibold text-[#0F2342]">#{r.id} · Booking #{r.bookingId} · Absent: {r.absentParty}</p>
                <p className="text-slate-600">{r.description}</p>
                <p className="mt-0.5">Status: <strong>{r.status}</strong></p>
              </div>
              {r.status === 'open' && (
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => reviewNoShow(r, 'confirmed')}>Confirm</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => reviewNoShow(r, 'dismissed')}>Dismiss</Button>
                </div>
              )}
            </div>
          ))}
        </SurfaceCard>
      )}

      {subTab === 'docs' && (
        <div className="space-y-4">
          <SurfaceCard className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#0F2342]">Provider Document Verification & Expiry Alerts</h3>
              <Button size="sm" variant="secondary" disabled={busy} onClick={runExpirySweep}>
                Run Expiry Check
              </Button>
            </div>
            {docs.length === 0 ? <p className="text-sm text-slate-500">No provider documents uploaded yet.</p> : docs.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0F2342]">{d.providerName || `Provider #${d.providerId}`} — {d.documentLabel}</p>
                  <p className="text-slate-600">
                    Type: {d.docType} · Expiry: {d.expiryDate || 'None'} · Status: <strong>{d.verificationStatus}</strong> · Alert: <strong>{d.alertLevel}</strong>
                    {d.documentUrl && (
                      <a
                        href={resolveAssetUrl(d.documentUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          if (isNativeApp()) {
                            e.preventDefault();
                            void openExternalUrl(resolveAssetUrl(d.documentUrl!));
                          }
                        }}
                        className="ml-2 font-semibold text-[#0F2342] underline"
                      >
                        View file
                      </a>
                    )}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy || d.alertLevel === 'expired'} onClick={() => reviewDoc(d, 'verified')}>Verify</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => reviewDoc(d, 'rejected')}>Reject</Button>
                </div>
              </div>
            ))}
          </SurfaceCard>
          <SurfaceCard className="p-4 space-y-2">
            <h3 className="font-display text-base font-bold text-[#0F2342]">Expiry Notification Dispatch Log</h3>
            {docNotifs.length === 0 ? (
              <p className="text-sm text-slate-500">No expiry reminders dispatched yet.</p>
            ) : (
              docNotifs.map((n) => (
                <div key={n.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2 text-xs">
                  <span>
                    <strong>{n.milestone.toUpperCase()}</strong> · {n.documentLabel || `Doc #${n.documentId}`} ({n.providerName || 'Provider'}) · <em>{n.channel}</em> — {n.detail}
                  </span>
                  <span className={`font-semibold uppercase ${n.status === 'sent' ? 'text-emerald-700' : n.status === 'failed' ? 'text-rose-700' : 'text-amber-700'}`}>
                    {n.status.replace('_', ' ')}
                  </span>
                </div>
              ))
            )}
          </SurfaceCard>
        </div>
      )}

      {subTab === 'policies' && (
        <SurfaceCard className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[#0F2342]">Cancellation Policy Rules</h3>
            {isSuperAdmin && (
              <Button
                size="sm"
                onClick={() =>
                  setEditingCancelPolicy({
                    name: '',
                    appliesToStatus: 'Accepted',
                    feeType: 'percent',
                    feePercent: 10,
                    flatFee: 0,
                    freeWindowHours: 6,
                    refundPercent: 90,
                    providerCompensationPercent: 5,
                    maxReschedulesPerBooking: 2,
                    rescheduleFreeHoursBefore: 4,
                    rescheduleFee: 0,
                    priority: 20,
                    isActive: true,
                    description: '',
                  })
                }
              >
                New Cancellation Rule
              </Button>
            )}
          </div>
          {policies.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <p className="font-semibold text-[#0F2342]">
                  {p.name} ({p.appliesToStatus}) {p.isActive === false ? '· Inactive' : ''}
                </p>
                <p className="text-slate-600">{p.description}</p>
                <p className="mt-1">
                  Free window: {p.freeWindowHours ?? p.minHoursBefore}h before · Fee ({p.feeType || 'percent'}): {p.feePercent}% + ₹{p.flatFee} · Refund: {p.refundPercent}% · Provider comp: {p.providerCompensationPercent}%
                </p>
              </div>
              {isSuperAdmin && (
                <Button size="sm" variant="secondary" onClick={() => setEditingCancelPolicy(p)}>
                  Edit
                </Button>
              )}
            </div>
          ))}
        </SurfaceCard>
      )}

      {subTab === 'payment_policies' && isSuperAdmin && (
        <SurfaceCard className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#0F2342]">Booking Payment Policies</h3>
              <p className="text-xs text-slate-500">
                Configure pay-on-site rules, manual UPI allowance, compulsory advance deposits, and platform fees per city or service.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() =>
                setEditingPayPolicy({
                  name: '',
                  advanceType: 'none',
                  advanceValue: 0,
                  advanceCompulsory: false,
                  payOnSiteAllowed: true,
                  upiManualAllowed: true,
                  onlineAllowed: false,
                  platformFeeFlat: 0,
                  platformFeePercent: 0,
                  priority: 20,
                  isActive: true,
                  description: '',
                })
              }
            >
              New Payment Policy
            </Button>
          </div>
          {paymentPolicies.length === 0 ? (
            <p className="text-sm text-slate-500">No custom payment policies configured yet.</p>
          ) : (
            paymentPolicies.map((pp) => (
              <div key={pp.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0F2342]">
                    {pp.name} {!pp.isActive ? '· Inactive' : ''}
                  </p>
                  <p className="text-slate-600">{pp.description}</p>
                  <p className="mt-1 text-slate-700">
                    Advance: {pp.advanceType === 'none' ? 'None' : pp.advanceType === 'flat' ? `₹${pp.advanceValue}` : `${pp.advanceValue}%`}
                    {pp.advanceCompulsory ? ' (Compulsory)' : ' (Optional)'} · Pay on Site: {pp.payOnSiteAllowed ? 'Yes' : 'No'} · Manual UPI: {pp.upiManualAllowed ? 'Yes' : 'No'} · Platform Fee: ₹{pp.platformFeeFlat} + {pp.platformFeePercent}%
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditingPayPolicy(pp)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => handleDeletePaymentPolicy(pp.id)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </SurfaceCard>
      )}

      {subTab === 'coupons' && (
        <div className="space-y-4">
          {isSuperAdmin && (
            <SurfaceCard className="p-4 space-y-3">
              <h3 className="font-display text-base font-bold text-[#0F2342]">Create Coupon (Explicit Funding Rule)</h3>
              <form onSubmit={handleCreateCoupon} className="grid gap-3 sm:grid-cols-3">
                <FormField label="Code" required>
                  <input value={cCode} onChange={(e) => setCCode(e.target.value.toUpperCase())} placeholder="SAVE100" className={inputClassName} required />
                </FormField>
                <FormField label="Title" required>
                  <input value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Launch Offer" className={inputClassName} required />
                </FormField>
                <FormField label="Type">
                  <select value={cType} onChange={(e) => setCType(e.target.value as 'flat' | 'percent')} className={selectClassName}>
                    <option value="flat">Flat (₹)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                </FormField>
                <FormField label="Value" required>
                  <input type="number" value={cValue} onChange={(e) => setCValue(e.target.value)} className={inputClassName} required min={1} />
                </FormField>
                <FormField label="Funded By">
                  <select value={cFunded} onChange={(e) => setCFunded(e.target.value as DiscountFundedBy)} className={selectClassName}>
                    <option value="platform">Platform (Provider Protected)</option>
                    <option value="shared">Shared Split</option>
                    <option value="provider">Provider (Explicit)</option>
                  </select>
                </FormField>
                {cFunded === 'shared' && (
                  <FormField label="Platform Share %">
                    <input type="number" value={cShare} onChange={(e) => setCShare(e.target.value)} min={0} max={100} className={inputClassName} />
                  </FormField>
                )}
                <div className="sm:col-span-3">
                  <Button type="submit" disabled={busy || !cCode.trim() || !cTitle.trim()}>Create Coupon</Button>
                </div>
              </form>
            </SurfaceCard>
          )}
          <SurfaceCard className="p-4 space-y-2">
            <h3 className="font-display text-base font-bold text-[#0F2342]">Active Coupons</h3>
            {coupons.length === 0 ? <p className="text-sm text-slate-500">No coupons created yet.</p> : coupons.map((c) => (
              <div key={c.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2 text-xs">
                <span><strong>{c.code}</strong> · {c.title} ({c.discountType === 'flat' ? `₹${c.discountValue}` : `${c.discountValue}%`}) · Funded: {c.discountFundedBy}</span>
                <span>Used: {c.usedCount}{c.usageLimitTotal ? `/${c.usageLimitTotal}` : ''}</span>
              </div>
            ))}
          </SurfaceCard>
        </div>
      )}

      {subTab === 'deletions' && isSuperAdmin && (
        <SurfaceCard className="p-4 space-y-2">
          <h3 className="font-display text-base font-bold text-[#0F2342]">Account Deletion Audit Trail</h3>
          {deletions.length === 0 ? <p className="text-sm text-slate-500">No account deletions recorded.</p> : deletions.map((d) => (
            <div key={d.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2 text-xs">
              <span><strong>#{d.id}</strong> · User #{d.userId} ({d.role}) — {d.reason}</span>
              <span>{d.status} · {new Date(d.requestedAt).toLocaleString()}</span>
            </div>
          ))}
        </SurfaceCard>
      )}

      {/* Waive Liability Modal */}
      <Modal
        open={Boolean(waiveTarget)}
        onClose={() => setWaiveTarget(null)}
        title={`Waive Cancellation Fee #${waiveTarget?.id || ''}`}
      >
        <form onSubmit={handleWaiveLiability} className="space-y-4">
          <NoticeBanner tone="info">
            Waiving ₹{waiveTarget?.amount || 0} for {waiveTarget?.customerName || 'customer'} clears this outstanding cancellation liability with an immutable audit note.
          </NoticeBanner>
          <FormField label="Waiver Reason" htmlFor="waiver-reason" required>
            <textarea
              id="waiver-reason"
              rows={3}
              required
              minLength={3}
              value={waiverReason}
              onChange={(e) => setWaiverReason(e.target.value)}
              placeholder="Explain why this fee is being waived..."
              className={textareaClassName}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWaiveTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={busy}>Confirm Waiver</Button>
          </div>
        </form>
      </Modal>

      {/* Edit/Create Cancellation Policy Modal */}
      <Modal
        open={Boolean(editingCancelPolicy)}
        onClose={() => setEditingCancelPolicy(null)}
        title={editingCancelPolicy?.id ? `Edit Policy — ${editingCancelPolicy.name}` : 'New Cancellation Policy'}
      >
        {editingCancelPolicy && (
          <form onSubmit={handleSaveCancelPolicy} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Policy Name" required>
                <input
                  required
                  value={editingCancelPolicy.name || ''}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, name: e.target.value })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Applies To Status">
                <select
                  value={editingCancelPolicy.appliesToStatus || 'Accepted'}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, appliesToStatus: e.target.value as any })}
                  className={selectClassName}
                >
                  <option value="Requested">Requested</option>
                  <option value="Partner Assigned">Partner Assigned</option>
                  <option value="Accepted">Accepted</option>
                  <option value="In Progress">In Progress</option>
                </select>
              </FormField>
              <FormField label="City Scope">
                <select
                  value={editingCancelPolicy.cityId ?? ''}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, cityId: e.target.value ? Number(e.target.value) : null })}
                  className={selectClassName}
                >
                  <option value="">All Cities</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </FormField>
              <FormField label="Service Scope">
                <select
                  value={editingCancelPolicy.serviceId ?? ''}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, serviceId: e.target.value ? Number(e.target.value) : null })}
                  className={selectClassName}
                >
                  <option value="">All Services</option>
                  {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </FormField>
              <FormField label="Fee Type">
                <select
                  value={editingCancelPolicy.feeType || 'percent'}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, feeType: e.target.value as 'percent' | 'flat' })}
                  className={selectClassName}
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="flat">Flat Amount (₹)</option>
                </select>
              </FormField>
              <FormField label="Free Window (Hours Before)">
                <input
                  type="number"
                  min={0}
                  value={editingCancelPolicy.freeWindowHours ?? editingCancelPolicy.minHoursBefore ?? 6}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, freeWindowHours: Number(e.target.value), minHoursBefore: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Fee %">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editingCancelPolicy.feePercent ?? 0}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, feePercent: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Flat Fee (₹)">
                <input
                  type="number"
                  min={0}
                  value={editingCancelPolicy.flatFee ?? 0}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, flatFee: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Refund %">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editingCancelPolicy.refundPercent ?? 100}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, refundPercent: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Provider Comp %">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editingCancelPolicy.providerCompensationPercent ?? 0}
                  onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, providerCompensationPercent: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
            </div>
            <FormField label="Description">
              <textarea
                rows={2}
                value={editingCancelPolicy.description || ''}
                onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, description: e.target.value })}
                className={textareaClassName}
              />
            </FormField>
            <label className="flex items-center gap-2 text-xs font-medium text-[#0F2342]">
              <input
                type="checkbox"
                checked={editingCancelPolicy.isActive ?? true}
                onChange={(e) => setEditingCancelPolicy({ ...editingCancelPolicy, isActive: e.target.checked })}
              />
              Policy active
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditingCancelPolicy(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>Save Policy</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit/Create Payment Policy Modal */}
      <Modal
        open={Boolean(editingPayPolicy)}
        onClose={() => setEditingPayPolicy(null)}
        title={editingPayPolicy?.id ? `Edit Payment Policy — ${editingPayPolicy.name}` : 'New Payment Policy'}
      >
        {editingPayPolicy && (
          <form onSubmit={handleSavePaymentPolicy} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Policy Name" required>
                <input
                  required
                  value={editingPayPolicy.name || ''}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, name: e.target.value })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Advance Type">
                <select
                  value={editingPayPolicy.advanceType || 'none'}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, advanceType: e.target.value as 'none' | 'flat' | 'percent' })}
                  className={selectClassName}
                >
                  <option value="none">No Advance</option>
                  <option value="flat">Flat Advance (₹)</option>
                  <option value="percent">Percent Advance (%)</option>
                </select>
              </FormField>
              <FormField label="City Scope">
                <select
                  value={editingPayPolicy.cityId ?? ''}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, cityId: e.target.value ? Number(e.target.value) : null })}
                  className={selectClassName}
                >
                  <option value="">All Cities</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </FormField>
              <FormField label="Service Scope">
                <select
                  value={editingPayPolicy.serviceId ?? ''}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, serviceId: e.target.value ? Number(e.target.value) : null })}
                  className={selectClassName}
                >
                  <option value="">All Services</option>
                  {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </FormField>
              <FormField label="Advance Value">
                <input
                  type="number"
                  min={0}
                  value={editingPayPolicy.advanceValue ?? 0}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, advanceValue: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Platform Fee Flat (₹)">
                <input
                  type="number"
                  min={0}
                  value={editingPayPolicy.platformFeeFlat ?? 0}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, platformFeeFlat: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Platform Fee %">
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={editingPayPolicy.platformFeePercent ?? 0}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, platformFeePercent: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
              <FormField label="Priority">
                <input
                  type="number"
                  min={0}
                  value={editingPayPolicy.priority ?? 10}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, priority: Number(e.target.value) })}
                  className={inputClassName}
                />
              </FormField>
            </div>
            <FormField label="Description">
              <textarea
                rows={2}
                value={editingPayPolicy.description || ''}
                onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, description: e.target.value })}
                className={textareaClassName}
              />
            </FormField>
            <div className="grid grid-cols-2 gap-2 text-xs text-[#0F2342]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editingPayPolicy.advanceCompulsory)}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, advanceCompulsory: e.target.checked })}
                />
                Advance Compulsory
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingPayPolicy.payOnSiteAllowed ?? true}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, payOnSiteAllowed: e.target.checked })}
                />
                Pay on Site Allowed
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingPayPolicy.upiManualAllowed ?? true}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, upiManualAllowed: e.target.checked })}
                />
                Manual UPI Allowed
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingPayPolicy.isActive ?? true}
                  onChange={(e) => setEditingPayPolicy({ ...editingPayPolicy, isActive: e.target.checked })}
                />
                Policy Active
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditingPayPolicy(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>Save Payment Policy</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
