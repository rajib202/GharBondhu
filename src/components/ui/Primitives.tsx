import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Home,
  MessageCircle,
  X,
  XCircle,
} from 'lucide-react';
import { buildWhatsAppLink } from '../../lib/api.ts';

export const BrandMark: React.FC<{ tone?: 'light' | 'dark' }> = ({ tone = 'dark' }) => (
  <span
    className={`font-display text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0 ${
      tone === 'light' ? 'text-white' : 'text-[#0F2342]'
    }`}
  >
    Ghar<span className="text-[#EA580C]">Bondhu</span>
  </span>
);

export const SafeImage: React.FC<{
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}> = ({ src, alt, className = 'w-full h-full object-cover', fallbackTitle }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0F2342] via-[#17325C] to-[#224478] text-white/90 ${className}`}
      >
        <Home className="h-8 w-8 text-[#EA580C] mb-2" aria-hidden="true" />
        {fallbackTitle && <span className="px-4 text-center text-xs font-medium tracking-wide">{fallbackTitle}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

// Clean unboxed semantic status text (no pill badge clutter)
export const StatusLabel: React.FC<{ status: string }> = ({ status }) => {
  const s = status.toLowerCase();
  let tone = 'text-slate-700';
  let Icon = Clock;

  if (['completed', 'paid', 'active', 'approved', 'verified', 'excellent', 'resolved', 'closed', 'launched', 'settled', 'available', 'confirmed'].includes(s)) {
    tone = 'text-emerald-700';
    Icon = CheckCircle2;
  } else if (['cancelled', 'rejected', 'suspended', 'urgent repair', 'unpaid', 'void', 'offline', 'failed', 'hidden', 'outstanding'].includes(s)) {
    tone = 'text-rose-700';
    Icon = XCircle;
  } else if (['pending', 'pending payment', 'verification pending', 'pending verification', 'needs attention', 'open', 'in review', 'busy', 'accrued', 'partially_collected', 'partially_settled', 'unsettled'].includes(s)) {
    tone = 'text-amber-700';
    Icon = AlertCircle;
  } else if (['confirmed', 'partner assigned', 'provider assigned', 'accepted', 'in progress', 'good', 'reviewed', 'processing', 'payable'].includes(s)) {
    tone = 'text-[#0F2342]';
    Icon = Clock;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${tone}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {status}
    </span>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    <p className="font-display text-base font-semibold text-[#0F2342]">{title}</p>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 inline-flex items-center rounded-lg bg-[#EA580C] px-4 py-2 text-sm font-medium text-white hover:bg-[#C2410C] transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, maxWidth = 'max-w-xl', children }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091529]/60 p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white shadow-xl animate-panel-enter`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4">
          <h3 className="font-display text-lg font-bold text-[#0F2342]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export const WhatsAppLink: React.FC<{
  phone: string;
  message: string;
  label?: string;
  className?: string;
}> = ({ phone, message, label = 'WhatsApp Support', className }) => (
  <a
    href={buildWhatsAppLink(phone, message)}
    target="_blank"
    rel="noopener noreferrer"
    className={
      className ||
      'inline-flex items-center gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0'
    }
  >
    <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    {label}
  </a>
);

export const DemoModeNotice: React.FC<{ dataMode: 'live' | 'demo' }> = ({ dataMode }) => {
  if (dataMode !== 'demo') return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-center text-xs text-amber-900">
      <strong className="font-semibold">Preview Demo Mode:</strong> Showing multi-city Assam sample data in memory. Connect MySQL in <code className="font-mono text-[11px]">.env</code> for live persistent storage.
    </div>
  );
};
