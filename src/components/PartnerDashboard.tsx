import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  ClipboardCheck,
  IndianRupee,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Upload,
  User,
} from 'lucide-react';
import type {
  BookingRecord,
  CatalogResponse,
  InspectionReportRecord,
  NotificationRecord,
  PartnerCommissionRecord,
  SafeUser,
} from '../shared/types.ts';
import { apiFetch, formatDateShort, formatINR, uploadSinglePhoto } from '../lib/api.ts';
import { CreateInspectionForm, InspectionReportCard } from './InspectionReportView.tsx';
import { BrandMark, DemoModeNotice, EmptyState, Modal, SafeImage, StatusLabel, WhatsAppLink } from './ui/Primitives.tsx';

type PartnerTab = 'jobs' | 'inspections' | 'earnings' | 'profile';

interface PartnerOverviewPayload {
  profile: SafeUser;
  jobs: BookingRecord[];
  commissions: PartnerCommissionRecord[];
  inspections: InspectionReportRecord[];
  notifications: NotificationRecord[];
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Complete job modal
  const [completingJob, setCompletingJob] = useState<BookingRecord | null>(null);
  const [completionNotes, setCompletionNotes] = useState('');
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState<'before' | 'after' | null>(null);

  // Reject modal
  const [rejectingJob, setRejectingJob] = useState<BookingRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Profile form
  const [skill, setSkill] = useState(user.partnerProfile?.primarySkill || '');
  const [area, setArea] = useState(user.partnerProfile?.serviceArea || '');
  const [bio, setBio] = useState(user.partnerProfile?.bio || '');

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<PartnerOverviewPayload>('/api/partner/overview');
      setData(res);
      onUserUpdated(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load partner dashboard.');
    } finally {
      setLoading(false);
    }
  }, [onUserUpdated]);

  useEffect(() => {
    loadData();
  }, []);

  const approvalStatus = data?.profile.partnerProfile?.approvalStatus || user.partnerProfile?.approvalStatus || 'pending';
  const isApproved = approvalStatus === 'approved';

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
      showNotice('Job declined and returned to admin queue.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decline job.');
    }
  };

  const handleStartJob = async (jobId: number) => {
    try {
      await apiFetch(`/api/partner/jobs/${jobId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'In Progress', note: 'Partner arrived on site and began work' }),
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
    try {
      await apiFetch(`/api/partner/jobs/${completingJob.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'Completed',
          note: 'Work completed with partner notes',
          completionNotes,
          beforePhotoUrl: beforeUrl,
          afterPhotoUrl: afterUrl,
        }),
      });
      setCompletingJob(null);
      setCompletionNotes('');
      setBeforeUrl(null);
      setAfterUrl(null);
      showNotice('Job completed and commission recorded.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete job.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: SafeUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ primarySkill: skill, serviceArea: area, bio }),
      });
      onUserUpdated(res.user);
      showNotice('Partner profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    }
  };

  const totalEarned = data?.commissions.reduce((s, c) => s + c.partnerPayout, 0) || 0;
  const totalPaid = data?.commissions.filter((c) => c.payoutStatus === 'Paid').reduce((s, c) => s + c.partnerPayout, 0) || 0;
  const assignedPropertyChoices = Array.from(
    new Map((data?.jobs || []).map((j) => [j.propertyId, { id: j.propertyId, label: `${j.propertyLabel} (${j.propertyLocality})` }])).values()
  );

  const navItems: { id: PartnerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'jobs', label: 'Assigned Jobs', icon: Briefcase },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
    { id: 'earnings', label: 'Earnings', icon: IndianRupee },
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
              <p className="font-semibold text-white">{user.fullName}</p>
              <p className="text-slate-400">Service Partner</p>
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
            <div className="flex items-center gap-2.5">
              <WhatsAppLink phone={catalog.whatsappNumber} message={`Hello GharSathi Ops, Partner ${user.fullName} checking in.`} label="Ops Help" />
              <button type="button" onClick={onLogout} className="lg:hidden rounded-lg border border-slate-300 p-2">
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
                    ? `Verified GharSathi Partner · Commission rate: ${data?.profile.partnerProfile?.commissionRate ?? 18}%`
                    : `Verification Status: ${approvalStatus}. An administrator must approve your account before jobs can be assigned.`}
                </span>
              </div>
              <StatusLabel status={approvalStatus} />
            </div>

            {toast && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{toast}</div>}
            {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}

            {loading || !data ? (
              <div className="h-40 rounded-xl border border-slate-200 bg-white animate-pulse" />
            ) : (
              <>
                {tab === 'jobs' && (
                  <div className="space-y-4">
                    {data.jobs.length === 0 ? (
                      <EmptyState
                        title="No jobs assigned yet"
                        description="When the GharSathi Dibrugarh admin assigns a service visit to you, it will appear here."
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
                              <p className="text-sm text-slate-600">{job.propertyLabel} — {job.propertyAddress}, {job.propertyLocality}</p>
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
                                  Decline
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
                                className="rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C]"
                              >
                                Upload Photos &amp; Complete
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </div>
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
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Total Net Earnings</p>
                        <p className="mt-1 font-mono text-2xl font-bold text-[#0F2342] tabular-nums">{formatINR(totalEarned)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Paid Out</p>
                        <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">{formatINR(totalPaid)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Pending Payout</p>
                        <p className="mt-1 font-mono text-2xl font-bold text-[#EA580C] tabular-nums">{formatINR(totalEarned - totalPaid)}</p>
                      </div>
                    </div>

                    {data.commissions.length === 0 ? (
                      <EmptyState title="No commission records yet" description="Completed jobs automatically create a transparent payout record." />
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                              <th className="px-5 py-3 font-semibold">Booking</th>
                              <th className="px-5 py-3 font-semibold">Service</th>
                              <th className="px-5 py-3 font-semibold">Gross</th>
                              <th className="px-5 py-3 font-semibold">Platform Fee</th>
                              <th className="px-5 py-3 font-semibold">Net Payout</th>
                              <th className="px-5 py-3 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {data.commissions.map((c) => (
                              <tr key={c.id}>
                                <td className="px-5 py-3 font-mono text-xs">{c.bookingCode}</td>
                                <td className="px-5 py-3 text-slate-700">{c.serviceName}</td>
                                <td className="px-5 py-3 font-mono tabular-nums">{formatINR(c.grossAmount)}</td>
                                <td className="px-5 py-3 font-mono tabular-nums text-slate-500">
                                  {formatINR(c.platformFee)} ({c.commissionRate}%)
                                </td>
                                <td className="px-5 py-3 font-mono tabular-nums font-bold text-[#0F2342]">{formatINR(c.partnerPayout)}</td>
                                <td className="px-5 py-3"><StatusLabel status={c.payoutStatus} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'profile' && (
                  <form onSubmit={handleSaveProfile} className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <h2 className="font-display text-lg font-bold text-[#0F2342]">Partner Profile</h2>
                    <div className="text-xs text-slate-500">
                      ID Proof: {data.profile.partnerProfile?.idProofType} (••••{data.profile.partnerProfile?.idProofLast4}) · {data.profile.partnerProfile?.experienceYears} yrs experience
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Skill</label>
                      <input value={skill} onChange={(e) => setSkill(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Service Areas in Dibrugarh</label>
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
      <nav className="lg:hidden fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white h-16">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-semibold ${
                tab === item.id ? 'text-[#EA580C]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label.split(' ')[0]}
            </button>
          );
        })}
      </nav>

      {/* Complete Job Modal */}
      <Modal open={Boolean(completingJob)} onClose={() => setCompletingJob(null)} title={`Complete ${completingJob?.bookingCode || ''}`}>
        <form onSubmit={handleCompleteJob} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Before Photo</label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 hover:bg-slate-100">
                <Upload className="h-4 w-4 mb-1" />
                {uploading === 'before' ? 'Uploading...' : beforeUrl ? 'Replace photo' : 'Upload Before'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && handlePhotoUpload('before', e.target.files[0])} />
              </label>
              {beforeUrl && <div className="aspect-[4/3] overflow-hidden rounded-lg border"><SafeImage src={beforeUrl} alt="Before" /></div>}
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">After Photo</label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 hover:bg-slate-100">
                <Upload className="h-4 w-4 mb-1" />
                {uploading === 'after' ? 'Uploading...' : afterUrl ? 'Replace photo' : 'Upload After'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && handlePhotoUpload('after', e.target.files[0])} />
              </label>
              {afterUrl && <div className="aspect-[4/3] overflow-hidden rounded-lg border"><SafeImage src={afterUrl} alt="After" /></div>}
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
          <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
            Mark Completed
          </button>
        </form>
      </Modal>

      {/* Reject Job Modal */}
      <Modal open={Boolean(rejectingJob)} onClose={() => setRejectingJob(null)} title="Decline Job Assignment">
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
            Confirm Decline
          </button>
        </form>
      </Modal>
    </div>
  );
};
