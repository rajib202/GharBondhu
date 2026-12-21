import React, { useEffect, useState } from 'react';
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
import { isNativeApp, openExternalUrl, resolveAssetUrl } from '../../lib/native.ts';

export const BrandMark: React.FC<{ tone?: 'light' | 'dark'; showIcon?: boolean; size?: 'sm' | 'md' }> = ({
  tone = 'dark',
  showIcon = true,
  size = 'md',
}) => {
  const [iconFailed, setIconFailed] = useState(false);
  const iconBox = size === 'sm' ? 'h-7 w-7 rounded-md' : 'h-8 w-8 rounded-lg';

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
      {showIcon &&
        (iconFailed ? (
          <span
            className={`${iconBox} inline-flex items-center justify-center bg-[#0F2342] text-white shrink-0`}
            style={{ backgroundColor: 'var(--gb-primary, #0F2342)' }}
            aria-hidden="true"
          >
            <Home className={size === 'sm' ? 'h-4 w-4 text-[#EA580C]' : 'h-4.5 w-4.5 text-[#EA580C]'} />
          </span>
        ) : (
          <img
            src="/favicon.ico"
            alt=""
            width={size === 'sm' ? 28 : 32}
            height={size === 'sm' ? 28 : 32}
            onError={() => setIconFailed(true)}
            className={`${iconBox} object-cover border border-slate-200/80 bg-white shrink-0`}
          />
        ))}
      <span
        className={`font-display ${
          size === 'sm' ? 'text-base' : 'text-lg'
        } font-extrabold tracking-tight ${
          tone === 'light' ? 'text-white' : 'text-[#0F2342]'
        }`}
        style={tone === 'light' ? undefined : { color: 'var(--gb-primary, #0F2342)' }}
      >
        Ghar
        <span
          className="text-[#EA580C]"
          style={{ color: tone === 'light' ? '#FDBA74' : 'var(--gb-accent, #EA580C)' }}
        >
          Bondhu
        </span>
      </span>
    </span>
  );
};

export const SafeImage: React.FC<{
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  loading?: 'lazy' | 'eager';
  fillContainer?: boolean;
}> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackTitle,
  loading = 'lazy',
  fillContainer = false,
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0F2342] via-[#17325C] to-[#224478] text-white/90 ${
          fillContainer ? 'absolute inset-0 w-full h-full' : className
        }`}
      >
        <Home className="h-8 w-8 text-[#EA580C] mb-2" aria-hidden="true" />
        {fallbackTitle && <span className="px-4 text-center text-xs font-medium tracking-wide">{fallbackTitle}</span>}
      </div>
    );
  }

  if (fillContainer) {
    return (
      <>
        {!loaded && (
          <div className="absolute inset-0 gb-skeleton" aria-hidden="true" />
        )}
        <img
          src={resolveAssetUrl(src)}
          alt={alt}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-150 ${
            loaded ? 'opacity-100' : 'opacity-0'
          } ${className}`}
        />
      </>
    );
  }

  return (
    <img
      src={resolveAssetUrl(src)}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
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
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}> = ({ title, description, actionLabel, onAction, secondaryActionLabel, onSecondaryAction }) => (
  <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
    <p className="font-display text-base font-semibold text-[#0F2342]">{title}</p>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">{description}</p>
    {(actionLabel && onAction) || (secondaryActionLabel && onSecondaryAction) ? (
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center justify-center min-h-[44px] rounded-lg bg-[#EA580C] px-4 py-2 text-sm font-medium text-white hover:bg-[#C2410C] transition-colors"
          >
            {actionLabel}
          </button>
        )}
        {secondaryActionLabel && onSecondaryAction && (
          <button
            type="button"
            onClick={onSecondaryAction}
            className="inline-flex items-center justify-center min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-[#0F2342] hover:bg-slate-50 transition-colors"
          >
            {secondaryActionLabel}
          </button>
        )}
      </div>
    ) : null}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  fixedHeightClass?: string;
  bodyClassName?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({
  open,
  onClose,
  title,
  maxWidth = 'max-w-xl',
  fixedHeightClass = '',
  bodyClassName = 'p-4 sm:p-6',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091529]/60 p-0 sm:p-4 overflow-hidden overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex flex-col w-full ${maxWidth} ${
          fixedHeightClass || 'max-h-[92dvh] sm:max-h-[90vh]'
        } overflow-hidden rounded-t-2xl sm:rounded-xl bg-white shadow-xl animate-panel-enter`}
      >
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 py-3.5 sm:py-4">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#0F2342] truncate min-w-0">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0 transition-colors"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain ${bodyClassName}`}>
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-slate-200 bg-white">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export const WhatsAppLink: React.FC<{
  phone: string;
  message: string;
  label?: string;
  className?: string;
}> = ({ phone, message, label = 'WhatsApp Support', className }) => {
  const href = buildWhatsAppLink(phone, message);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        if (isNativeApp()) {
          e.preventDefault();
          void openExternalUrl(href);
        }
      }}
      className={
        className ||
        'inline-flex items-center gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0'
      }
    >
      <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </a>
  );
};

export const DemoModeNotice: React.FC<{ dataMode: 'live' | 'demo' }> = ({ dataMode }) => {
  if (dataMode !== 'demo') return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-center text-xs text-amber-900">
      <strong className="font-semibold">Preview Demo Mode:</strong> Showing multi-city Assam sample data in memory. Connect MySQL in <code className="font-mono text-[11px]">.env</code> for live persistent storage.
    </div>
  );
};
