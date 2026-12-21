import React, { useCallback, useEffect, useState } from 'react';
import { Mail, RefreshCw, Send } from 'lucide-react';
import type {
  AdminEmailNotificationSettings,
  EmailNotificationEventsConfig,
  EmailNotificationLogRecord,
} from '../../shared/types.ts';
import { apiFetch, formatDateTimeShort } from '../../lib/api.ts';
import {
  Button,
  DataTableShell,
  ErrorBanner,
  FormField,
  NoticeBanner,
  StatusLabel,
  SurfaceCard,
  inputClassName,
} from '../ui/index.ts';

const EVENT_LABELS: Array<{ key: keyof EmailNotificationEventsConfig; label: string; description: string }> = [
  { key: 'new_booking', label: 'New Booking Created', description: 'Notify customer + matching city admin + super admin.' },
  { key: 'booking_confirmed_assigned', label: 'Provider Assigned / Confirmed', description: 'Notify customer + assigned provider + local admins.' },
  { key: 'customer_cancelled', label: 'Customer Cancelled Booking', description: 'Notify provider + matching city admin + super admin with fee details.' },
  { key: 'provider_unable_cancelled', label: 'Provider Unable to Fulfil', description: 'Alert customer (₹0 fee + 100% refund) + matching city admin + super admin.' },
  { key: 'provider_registered', label: 'New Provider Registered', description: 'Alert city admin + super admin when a pro awaits approval.' },
  { key: 'refund_dispute_opened', label: 'Refund / Dispute Filed', description: 'Alert city admin + super admin for refund or dispute review.' },
  { key: 'payout_requested', label: 'Provider Payout Requested', description: 'Alert finance admins on new provider withdrawal request.' },
  { key: 'payment_submitted', label: 'Payment Submitted for Verification', description: 'Alert city/finance admins when UPI/manual reference is submitted.' },
];

export const AdminEmailSettingsTab: React.FC = () => {
  const [settings, setSettings] = useState<AdminEmailNotificationSettings | null>(null);
  const [logs, setLogs] = useState<EmailNotificationLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [smtpEnabled, setSmtpEnabled] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [clearPassword, setClearPassword] = useState(false);
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('GharBondhu');
  const [events, setEvents] = useState<EmailNotificationEventsConfig>({
    new_booking: true,
    booking_confirmed_assigned: true,
    customer_cancelled: true,
    provider_unable_cancelled: true,
    provider_registered: true,
    refund_dispute_opened: true,
    payout_requested: true,
    payment_submitted: true,
  });

  const [testTarget, setTestTarget] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sRes, lRes] = await Promise.all([
        apiFetch<{ settings: AdminEmailNotificationSettings }>('/api/admin/email-settings'),
        apiFetch<{ logs: EmailNotificationLogRecord[] }>('/api/admin/email-logs?limit=60'),
      ]);
      const st = sRes.settings;
      setSettings(st);
      setSmtpEnabled(Boolean(st.smtpEnabled));
      setSmtpHost(st.smtpHost || '');
      setSmtpPort(String(st.smtpPort || 587));
      setSmtpSecure(Boolean(st.smtpSecure));
      setSmtpUser(st.smtpUser || '');
      setSmtpPassword('');
      setClearPassword(false);
      setFromEmail(st.fromEmail || '');
      setFromName(st.fromName || 'GharBondhu');
      if (st.events) setEvents(st.events);
      setLogs(lRes.logs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load SMTP settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ settings: AdminEmailNotificationSettings }>('/api/admin/email-settings', {
        method: 'PUT',
        body: JSON.stringify({
          smtpEnabled,
          smtpHost: smtpHost.trim(),
          smtpPort: Number(smtpPort) || 587,
          smtpSecure,
          smtpUser: smtpUser.trim(),
          smtpPass: clearPassword ? '' : smtpPassword || undefined,
          clearSmtpPass: clearPassword,
          fromEmail: fromEmail.trim(),
          fromName: fromName.trim() || 'GharBondhu',
          events,
        }),
      });
      setSettings(res.settings);
      setSmtpPassword('');
      setClearPassword(false);
      setNotice('SMTP configuration and notification triggers saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save SMTP settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ sent: boolean; messageId?: string; error?: string }>(
        '/api/admin/email-settings/test',
        {
          method: 'POST',
          body: JSON.stringify({ targetEmail: testTarget.trim() || undefined }),
        }
      );
      if (res.sent) {
        setNotice(`Test email sent${res.messageId ? ` (${res.messageId})` : ''}.`);
      } else {
        setError(res.error || 'Test email could not be delivered.');
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test email failed.');
    } finally {
      setTesting(false);
    }
  };

  if (loading && !settings) {
    return <div className="h-40 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {notice && <NoticeBanner tone="success">{notice}</NoticeBanner>}

      <SurfaceCard>
        <form onSubmit={handleSave} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2342] flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
                SMTP Server & Role-Scoped Email Notifications
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Super Admin receives platform-wide alerts; City Admins receive alerts strictly for their assigned city only.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2342] cursor-pointer">
              <input
                type="checkbox"
                checked={smtpEnabled}
                onChange={(e) => setSmtpEnabled(e.target.checked)}
              />
              Enable Outbound SMTP Emails
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <FormField label="SMTP Host" htmlFor="smtp-host">
              <input
                id="smtp-host"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.hostinger.com"
                className={inputClassName}
              />
            </FormField>
            <FormField label="SMTP Port" htmlFor="smtp-port">
              <input
                id="smtp-port"
                type="number"
                min={1}
                max={65535}
                value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value)}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </FormField>
            <FormField label="Transport Security" htmlFor="smtp-secure">
              <label className="flex items-center gap-2 pt-2.5 text-xs text-[#0F2342] cursor-pointer">
                <input
                  id="smtp-secure"
                  type="checkbox"
                  checked={smtpSecure}
                  onChange={(e) => setSmtpSecure(e.target.checked)}
                />
                Use Implicit TLS / SSL (Port 465)
              </label>
            </FormField>
            <FormField label="SMTP Username" htmlFor="smtp-user">
              <input
                id="smtp-user"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="alerts@gharbondhu.com"
                className={inputClassName}
              />
            </FormField>
            <FormField
              label="SMTP Password"
              htmlFor="smtp-pass"
              hint={
                settings?.smtpHasPassword
                  ? `Stored (${settings.smtpPasswordMasked || '••••'}) — leave blank to keep existing.`
                  : 'Never displayed once saved.'
              }
            >
              <input
                id="smtp-pass"
                type="password"
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
                disabled={clearPassword}
                placeholder={settings?.smtpHasPassword ? '•••••••• (unchanged)' : 'Enter SMTP password'}
                className={inputClassName}
              />
              {settings?.smtpHasPassword && (
                <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-rose-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearPassword}
                    onChange={(e) => setClearPassword(e.target.checked)}
                  />
                  Clear saved password
                </label>
              )}
            </FormField>
            <FormField label="Sender Email (From)" htmlFor="smtp-from-email">
              <input
                id="smtp-from-email"
                type="email"
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                placeholder="no-reply@gharbondhu.com"
                className={inputClassName}
              />
            </FormField>
            <FormField label="Sender Display Name" htmlFor="smtp-from-name">
              <input
                id="smtp-from-name"
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="GharBondhu"
                className={inputClassName}
              />
            </FormField>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Event Triggers
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {EVENT_LABELS.map((ev) => (
                <label
                  key={ev.key}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs cursor-pointer hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(events[ev.key])}
                    onChange={(e) =>
                      setEvents((prev) => ({ ...prev, [ev.key]: e.target.checked }))
                    }
                  />
                  <span>
                    <strong className="block text-[#0F2342]">{ev.label}</strong>
                    <span className="text-slate-500">{ev.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save SMTP Settings'}
            </Button>
          </div>
        </form>
      </SurfaceCard>

      <SurfaceCard>
        <form onSubmit={handleSendTest} className="flex flex-col sm:flex-row sm:items-end gap-3">
          <FormField
            label="Send Test Email"
            htmlFor="smtp-test-target"
            hint="Uses saved SMTP configuration above (save changes first)."
            className="flex-1"
          >
            <input
              id="smtp-test-target"
              type="email"
              value={testTarget}
              onChange={(e) => setTestTarget(e.target.value)}
              placeholder="Defaults to your Super Admin email if blank"
              className={inputClassName}
            />
          </FormField>
          <Button type="submit" variant="secondary" disabled={testing}>
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {testing ? 'Sending…' : 'Send Test Email'}
          </Button>
        </form>
      </SurfaceCard>

      <DataTableShell
        title="Recent Email Delivery Logs"
        description={`${logs.length} recent outbound attempt(s)`}
        toolbar={
          <Button type="button" size="sm" variant="secondary" onClick={() => void loadAll()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        }
      >
        {logs.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">No email notifications dispatched yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Recipient</th>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Subject</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#0F2342]">{l.recipientEmail}</div>
                    <div className="text-[11px] text-slate-500">{l.recipientRole}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-700">{l.eventType}</td>
                  <td className="px-4 py-3 text-slate-700">
                    <div>{l.subject}</div>
                    {l.lastError && <div className="text-[11px] text-rose-700">{l.lastError}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel
                      status={l.status === 'sent' ? 'Completed' : l.status === 'failed' ? 'Rejected' : 'Pending'}
                    />
                    <span className="ml-1.5 text-[11px] text-slate-500">{l.status}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums">
                    {formatDateTimeShort(l.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DataTableShell>
    </div>
  );
};
