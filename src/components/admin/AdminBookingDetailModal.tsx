import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Clock,
  Eye,
  History,
  Lock,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type {
  BookingRecord,
  BookingStatus,
  ProviderEarningRecord,
} from '../../shared/types.ts';
import { apiFetch, formatDateShort, formatDateTimeShort, formatINR } from '../../lib/api.ts';
import { Modal, SafeImage, StatusLabel } from '../ui/Primitives.tsx';

export const AdminBookingDetailModal: React.FC<{
  bookingId: number | null;
  initialBooking?: BookingRecord | null;
  earnings: ProviderEarningRecord[];
  isSuperAdmin: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({
  bookingId,
  initialBooking,
  earnings,
  isSuperAdmin,
  onClose,
  onRefresh,
  onNotify,
  onError,
}) => {
  const [booking, setBooking] = useState<BookingRecord | null>(initialBooking || null);
  const [loading, setLoading] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  // Super Admin Exceptional Correction form state
  const [correctionType, setCorrectionType] = useState<
    'notes_correction' | 'metadata_correction' | 'amount_adjustment' | 'status_reopen'
  >('notes_correction');
  const [reason, setReason] = useState('');
  const [newStatus, setNewStatus] = useState<BookingStatus>('In Progress');
  const [quotedAmount, setQuotedAmount] = useState('');
  const [completionNotes, setCompletionNotes] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredSlot, setPreferredSlot] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!bookingId) {
      setBooking(null);
      return;
    }
    setBooking(initialBooking || null);
    let active = true;
    setLoading(true);
    apiFetch<{ booking: BookingRecord }>(`/api/admin/bookings/${bookingId}`)
      .then((res) => {
        if (!active) return;
        setBooking(res.booking);
        setQuotedAmount(String(res.booking.quotedAmount));
        setCompletionNotes(res.booking.completionNotes || '');
        setPreferredDate(res.booking.preferredDate || '');
        setPreferredSlot(res.booking.preferredSlot || '');
      })
      .catch((err) => {
        if (!active) return;
        onError(err instanceof Error ? err.message : 'Unable to load booking detail.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bookingId, initialBooking, onError]);

  const earning = booking ? earnings.find((e) => e.bookingId === booking.id) : undefined;
  const isCompleted = booking?.status === 'Completed';

  const handleApplyCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking || !isSuperAdmin) return;
    if (reason.trim().length < 5) {
      onError('A clear correction reason (minimum 5 characters) is mandatory.');
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        correctionType,
        reason: reason.trim(),
      };
      if (correctionType === 'status_reopen') {
        payload.newStatus = newStatus;
      } else if (correctionType === 'amount_adjustment') {
        payload.quotedAmount = Number(quotedAmount);
      } else if (correctionType === 'notes_correction') {
        payload.completionNotes = completionNotes;
      } else if (correctionType === 'metadata_correction') {
        if (preferredDate) payload.preferredDate = preferredDate;
        if (preferredSlot) payload.preferredSlot = preferredSlot;
        payload.completionNotes = completionNotes;
      }

      const res = await apiFetch<{ booking: BookingRecord }>(`/api/admin/bookings/${booking.id}/correct`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setBooking(res.booking);
      setReason('');
      onNotify(`Booking ${booking.bookingCode} correction logged and applied.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not apply booking correction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        open={Boolean(bookingId)}
        onClose={onClose}
        title={booking ? `Booking Details — ${booking.bookingCode}` : 'Booking Details'}
        maxWidth="max-w-4xl"
      >
        {loading && !booking ? (
          <div className="h-48 rounded-xl bg-slate-100 animate-pulse" />
        ) : !booking ? (
          <p className="text-sm text-slate-500">Booking record unavailable.</p>
        ) : (
          <div className="space-y-6">
            {/* Header Summary */}
            <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#0F2342]">{booking.bookingCode}</span>
                  <StatusLabel status={booking.status} />
                  {isCompleted && (
                    <span className="inline-flex items-center gap-1 rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      <Lock className="h-3 w-3" /> Immutable Record
                    </span>
                  )}
                </div>
                <h4 className="font-display text-lg font-bold text-[#0F2342]">{booking.serviceName}</h4>
                <p className="text-xs text-slate-600">
                  Category: <strong>{booking.serviceCategory}</strong> · Scheduled{' '}
                  <span className="font-mono">{formatDateShort(booking.preferredDate)}</span> ({booking.preferredSlot})
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Booking Value ({booking.pricingType})</p>
                <p className="font-mono text-xl font-bold text-[#0F2342] tabular-nums">
                  {booking.pricingType === 'quotation' && booking.quotedAmount === 0
                    ? 'On Quote'
                    : formatINR(booking.quotedAmount)}
                </p>
                <p className="text-[11px] text-slate-400 font-mono">
                  Created {formatDateTimeShort(booking.createdAt)}
                </p>
              </div>
            </div>

            {/* Customer, Property & Provider Info */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                <p className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Customer</p>
                <p className="text-sm font-bold text-[#0F2342]">{booking.customerName}</p>
                <p className="font-mono text-slate-600">{booking.customerPhone}</p>
                {booking.customerNotes && (
                  <p className="mt-2 rounded bg-slate-50 p-2 text-slate-700 border border-slate-100">
                    &ldquo;{booking.customerNotes}&rdquo;
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                <p className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Property Location</p>
                <p className="text-sm font-bold text-[#0F2342]">{booking.propertyLabel}</p>
                <p className="text-slate-600">{booking.propertyAddress}</p>
                <p className="text-slate-600">
                  {booking.serviceAreaName || booking.propertyLocality}
                  {booking.cityName ? `, ${booking.cityName}` : ''}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                <p className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Assigned Provider &amp; Split</p>
                <p className="text-sm font-bold text-[#0F2342]">
                  {booking.assignedPartnerName || 'Unassigned'}
                </p>
                {earning ? (
                  <div className="pt-1 space-y-0.5 text-slate-600">
                    <p>
                      Provider Net:{' '}
                      <strong className="font-mono text-emerald-700">{formatINR(earning.providerEarning)}</strong>
                    </p>
                    <p>
                      Platform Fee:{' '}
                      <strong className="font-mono text-[#EA580C]">
                        {formatINR(earning.platformCommission)} ({earning.platformPercent}%)
                      </strong>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Mode: {earning.customerPaymentMode === 'cash_provider' ? 'Cash to Provider' : earning.customerPaymentMode === 'upi_platform' ? 'UPI to Platform' : 'Unsettled'} · Fee Status: {earning.platformFeeStatus || 'unsettled'}
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-500 pt-1">Commission split generates upon verified completion.</p>
                )}
              </div>
            </div>

            {/* Completion Notes & Media Evidence */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h5 className="font-display text-sm font-bold text-[#0F2342] flex items-center gap-2">
                  <Camera className="h-4 w-4 text-[#EA580C]" />
                  Before &amp; After Work Verification Media
                </h5>
                {booking.completionNotes && (
                  <span className="text-xs text-slate-600">Completion Notes Attached</span>
                )}
              </div>

              {booking.completionNotes && (
                <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                  <strong>Provider Completion Summary:</strong> {booking.completionNotes}
                </p>
              )}

              {(booking.media && booking.media.length > 0) || booking.beforePhotoUrl || booking.afterPhotoUrl ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(booking.media && booking.media.length > 0
                    ? booking.media
                    : [
                        ...(booking.beforePhotoUrl
                          ? [{ id: 1, bookingId: booking.id, mediaType: 'before' as const, photoUrl: booking.beforePhotoUrl, uploadedBy: 0, uploadedByName: booking.assignedPartnerName || 'Provider', notes: '', uploadedAt: booking.updatedAt }]
                          : []),
                        ...(booking.afterPhotoUrl
                          ? [{ id: 2, bookingId: booking.id, mediaType: 'after' as const, photoUrl: booking.afterPhotoUrl, uploadedBy: 0, uploadedByName: booking.assignedPartnerName || 'Provider', notes: '', uploadedAt: booking.updatedAt }]
                          : []),
                      ]
                  ).map((m) => (
                    <div key={`${m.id}-${m.mediaType}`} className="rounded-lg border border-slate-200 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto(m.photoUrl)}
                        className="relative block w-full aspect-[16/10] bg-slate-100 group"
                      >
                        <SafeImage src={m.photoUrl} alt={`${m.mediaType} photo`} />
                        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-slate-900/75 px-2 py-1 text-[11px] font-semibold text-white">
                          <Eye className="h-3 w-3" /> Enlarge
                        </span>
                      </button>
                      <div className="px-3 py-2 bg-slate-50 text-xs flex items-center justify-between gap-2">
                        <span className="font-semibold uppercase text-[#0F2342]">{m.mediaType} Photo</span>
                        <span className="text-slate-500 font-mono text-[11px]">
                          {m.uploadedByName} · {formatDateTimeShort(m.uploadedAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No Before/After photos uploaded yet.</p>
              )}
            </div>

            {/* Chronological Status & Assignment Timelines */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <h5 className="font-display text-sm font-bold text-[#0F2342] flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#0F2342]" /> Status Timeline
                </h5>
                <ol className="space-y-2.5 text-xs">
                  {booking.history.map((h) => (
                    <li key={h.id} className="border-l-2 border-slate-200 pl-3 py-0.5 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F2342]">
                          {h.fromStatus ? `${h.fromStatus} → ` : ''}
                          {h.toStatus}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">{formatDateTimeShort(h.changedAt)}</span>
                      </div>
                      <p className="text-slate-600">
                        By {h.changedByName} ({h.changedByRole}){h.note ? ` — ${h.note}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <h5 className="font-display text-sm font-bold text-[#0F2342] flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#0F2342]" /> Provider Assignment History
                </h5>
                {(booking.assignments || []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {booking.assignedPartnerName
                      ? `Currently assigned to ${booking.assignedPartnerName}.`
                      : 'No assignment events recorded yet.'}
                  </p>
                ) : (
                  <ol className="space-y-2.5 text-xs">
                    {booking.assignments!.map((a) => (
                      <li key={a.id} className="border-l-2 border-orange-200 pl-3 py-0.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#0F2342]">{a.partnerName}</span>
                          <span className="font-mono text-[11px] text-slate-400">{formatDateTimeShort(a.assignedAt)}</span>
                        </div>
                        <p className="text-slate-600">
                          Assigned by {a.assignedByName} · <span className="uppercase text-[10px] font-semibold">{a.assignmentStatus}</span>
                          {a.rejectionReason ? ` — ${a.rejectionReason}` : ''}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>

            {/* Correction Audit History */}
            {(booking.corrections || []).length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                <h5 className="font-display text-sm font-bold text-amber-900 flex items-center gap-2">
                  <History className="h-4 w-4" /> Super Admin Exceptional Correction Audit Log
                </h5>
                <div className="space-y-2">
                  {booking.corrections!.map((c) => (
                    <div key={c.id} className="rounded-lg bg-white border border-amber-200 p-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F2342] uppercase">{c.correctionType.replace('_', ' ')}</span>
                        <span className="font-mono text-slate-500">{c.adminName} · {formatDateTimeShort(c.createdAt)}</span>
                      </div>
                      <p className="text-slate-700"><strong>Reason:</strong> {c.reason}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-[11px] text-slate-500">
                        <div className="rounded bg-slate-50 p-2">Before: {JSON.stringify(c.previousSnapshot)}</div>
                        <div className="rounded bg-slate-50 p-2">After: {JSON.stringify(c.newSnapshot)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Exceptional Correction Section (Super Admin ONLY) */}
            {isSuperAdmin ? (
              <form onSubmit={handleApplyCorrection} className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
                  <div>
                    <h5 className="font-display text-sm font-bold text-rose-900">
                      Super Admin Exceptional Correction
                    </h5>
                    <p className="text-xs text-rose-800">
                      Completed bookings are immutable for regular operations and City Admins. Only Super Admin can apply audited adjustments below (financial reopen/amount changes require no settled payouts or collections).
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Correction Action</label>
                    <select
                      value={correctionType}
                      onChange={(e) =>
                        setCorrectionType(
                          e.target.value as 'notes_correction' | 'metadata_correction' | 'amount_adjustment' | 'status_reopen'
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="notes_correction">Correct Completion Notes</option>
                      <option value="metadata_correction">Correct Date / Slot / Notes</option>
                      <option value="amount_adjustment">Adjust Booking Amount (unsettled only)</option>
                      <option value="status_reopen">Reopen Completed Booking (unsettled only)</option>
                    </select>
                  </div>
                  {correctionType === 'status_reopen' && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Target Status</label>
                      <select
                        value={newStatus}
                        onChange={(e) => setNewStatus(e.target.value as BookingStatus)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="In Progress">In Progress</option>
                        <option value="Accepted">Accepted</option>
                        <option value="Partner Assigned">Partner Assigned</option>
                      </select>
                    </div>
                  )}
                  {correctionType === 'amount_adjustment' && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">New Booking Amount (₹)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        required
                        value={quotedAmount}
                        onChange={(e) => setQuotedAmount(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  )}
                  {correctionType === 'metadata_correction' && (
                    <>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Preferred Date</label>
                        <input
                          type="date"
                          value={preferredDate}
                          onChange={(e) => setPreferredDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Preferred Slot</label>
                        <input
                          value={preferredSlot}
                          onChange={(e) => setPreferredSlot(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </>
                  )}
                </div>
                {(correctionType === 'notes_correction' || correctionType === 'metadata_correction') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Completion Notes</label>
                    <textarea
                      rows={2}
                      value={completionNotes}
                      onChange={(e) => setCompletionNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mandatory Audit Reason <span className="text-rose-600">*</span>
                  </label>
                  <input
                    required
                    minLength={5}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explain why this exceptional correction is authorized..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  {submitting ? 'Applying...' : 'Apply Audited Correction'}
                </button>
              </form>
            ) : isCompleted ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                This booking is Completed and locked. Contact a Super Admin if an exceptional post-completion correction is required.
              </div>
            ) : null}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(previewPhoto)} onClose={() => setPreviewPhoto(null)} title="Booking Photo Evidence" maxWidth="max-w-3xl">
        {previewPhoto && (
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
            <SafeImage src={previewPhoto} alt="Booking evidence preview" className="max-h-[75vh] w-full object-contain" />
          </div>
        )}
      </Modal>
    </>
  );
};
