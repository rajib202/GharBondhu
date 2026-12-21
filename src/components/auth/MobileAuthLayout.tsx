import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  Smartphone,
  User,
} from 'lucide-react';
import type { CityRecord } from '../../shared/types.ts';
import type { PendingPhoneOtpSession } from '../../lib/firebaseClient.ts';
import { LanguageSwitcher, useI18n } from '../../lib/i18n.tsx';
import { BrandMark, DemoModeNotice, ErrorBanner } from '../ui/index.ts';

export interface MobileAuthLayoutProps {
  dataMode: 'live' | 'demo';
  cities: CityRecord[];
  demoHints?: { customerEmail: string; note: string };
  embedded?: boolean;
  onSkip?: () => void;
  onBack: () => void;
  onOpenProviderRegister: () => void;
  onOpenProfessionalPortal: () => void;

  step: 'lookup' | 'not_found' | 'login' | 'register';
  onResetToLookup: () => void;

  lookupInput: string;
  onLookupInputChange: (val: string) => void;
  lookupLoading: boolean;
  onLookupSubmit: (e: React.FormEvent) => void;

  identifier: string;
  onIdentifierChange: (val: string) => void;
  password: string;
  onPasswordChange: (val: string) => void;
  fullName: string;
  onFullNameChange: (val: string) => void;
  phone: string;
  onPhoneChange: (val: string) => void;
  emailOptional: string;
  onEmailOptionalChange: (val: string) => void;
  city: string;
  onCityChange: (val: string) => void;
  isNri: boolean;
  onIsNriChange: (val: boolean) => void;

  lookupMethods: { password: boolean; otp: boolean; google: boolean } | null;
  loginMethod: 'password' | 'otp';
  onLoginMethodChange: (next: 'password' | 'otp') => void;

  firebaseEnabled: boolean;
  anyOtpEnabled: boolean;
  googleLoading: boolean;
  onGoogleSignIn: () => void;

  loading: boolean;
  otpSending: boolean;
  otpVerifying: boolean;
  error: string;
  onClearError: () => void;
  infoNotice: string;

  // Register OTP
  otpSession: PendingPhoneOtpSession | null;
  smsRegChallengeId: string | null;
  otpInput: string;
  onOtpInputChange: (val: string) => void;
  firebasePhoneIdToken: string | null;
  smsRegToken: string | null;
  onSendRegisterOtp: () => void;
  onConfirmRegisterOtp: () => void;

  // Login OTP
  loginPhone: string;
  onLoginPhoneChange: (val: string) => void;
  loginOtpSession: PendingPhoneOtpSession | null;
  smsLoginChallengeId: string | null;
  loginOtpInput: string;
  onLoginOtpInputChange: (val: string) => void;
  onSendLoginOtp: () => void;
  onConfirmLoginOtp: (e: React.FormEvent) => void;

  // Google phone verification completion
  pendingGoogleToken: { idToken: string; email: string | null; displayName: string | null } | null;

  // Submit password login or signup
  onSubmitForm: (e: React.FormEvent) => void;

  // Forgot password drawer
  forgotOpen: boolean;
  onToggleForgotOpen: (next?: boolean) => void;
  forgotPhone: string;
  onForgotPhoneChange: (val: string) => void;
  forgotOtpSession: PendingPhoneOtpSession | null;
  forgotSmsChallengeId: string | null;
  forgotOtp: string;
  onForgotOtpChange: (val: string) => void;
  forgotNewPassword: string;
  onForgotNewPasswordChange: (val: string) => void;
  forgotBusy: boolean;
  forgotError: string;
  onClearForgotError: () => void;
  forgotSuccess: string;
  onSendForgotOtp: () => void;
  onCompleteForgotReset: (e: React.FormEvent) => void;

  // Demo quick fill
  onFillDemoLogin: () => void;
}

const GoogleLogoMark: React.FC = () => (
  <svg
    className="h-5 w-5 shrink-0"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

const mobileFieldClass =
  'w-full min-h-[52px] rounded-2xl border border-slate-200/90 bg-[#F8FAFC] text-[15px] text-[#0F172A] placeholder:text-slate-400 transition-all duration-150 focus:border-[#0F2342] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#0F2342]/10';

export const MobileAuthLayout: React.FC<MobileAuthLayoutProps> = (props) => {
  const { t } = useI18n();
  const [showPassword, setShowPassword] = useState(false);

  const effectiveStep = props.step === 'not_found' ? 'register' : props.step;
  const looksLikeEmail = props.lookupInput.includes('@');
  const otpAvailableForAccount = Boolean(
    props.anyOtpEnabled && (props.lookupMethods === null ? props.loginPhone.length >= 10 : props.lookupMethods.otp)
  );
  const identifierDisplay = props.identifier || props.lookupInput || props.phone || props.emailOptional;

  const headerTitle =
    effectiveStep === 'lookup'
      ? 'Welcome to GharBondhu'
      : effectiveStep === 'login'
        ? 'Welcome back'
        : props.pendingGoogleToken
          ? 'Verify your mobile'
          : 'Create your account';

  const headerSubtitle =
    effectiveStep === 'lookup'
      ? 'Trusted home services across Assam, one tap away.'
      : effectiveStep === 'login'
        ? 'Choose how you would like to sign in securely.'
        : props.pendingGoogleToken
          ? 'Confirm your 10-digit mobile number to finish setup.'
          : 'No account found yet—complete your details below.';

  return (
    <div className="min-h-screen flex flex-col gb-auth-header-bg text-[#0F172A]">
      {!props.embedded && <DemoModeNotice dataMode={props.dataMode} />}

      {/* Deep Navy Hero Header */}
      <div className="px-5 pt-4 pb-7 gb-safe-top text-white shrink-0">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={effectiveStep === 'lookup' ? props.onBack : props.onResetToLookup}
            aria-label={effectiveStep === 'lookup' ? 'Go back' : 'Change mobile or email'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-white border border-white/15 backdrop-blur-sm transition-transform active:scale-95 hover:bg-white/15"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          {props.embedded && props.onSkip ? (
            <button
              type="button"
              onClick={props.onSkip}
              className="min-h-[44px] px-3 text-sm font-semibold text-white/90 hover:text-white transition-colors"
            >
              Skip for now
            </button>
          ) : (
            <div className="shrink-0">
              <LanguageSwitcher compact tone="dark" />
            </div>
          )}
        </div>

        <div className="mt-6 space-y-2.5">
          <BrandMark tone="light" size="md" />
          <h1 className="font-display text-[26px] leading-[1.15] font-bold tracking-tight text-white text-balance pt-1">
            {headerTitle}
          </h1>
          <p className="text-[14px] leading-relaxed text-slate-200/90 max-w-xs">
            {headerSubtitle}
          </p>
        </div>
      </div>

      {/* Rounded Floating White Sheet */}
      <main className="flex-1 flex flex-col rounded-t-[28px] bg-white px-5 pt-6 pb-8 gb-safe-bottom shadow-[0_-14px_40px_rgba(9,21,41,0.24)] gb-sheet-rise">
        {/* Invisible reCAPTCHA mount point for Firebase Phone OTP */}
        <div id="gb-customer-recaptcha" />

        {/* STEP 1: Single Field Entry (Mobile or Email) + Next + Google Sign-In */}
        {effectiveStep === 'lookup' && (
          <div className="flex-1 flex flex-col justify-between gb-step-swap">
            <form onSubmit={props.onLookupSubmit} className="space-y-5">
              <div className="space-y-2">
                <label
                  htmlFor="mob-cust-lookup"
                  className="block text-[13px] font-semibold text-[#0F2342] pl-0.5"
                >
                  Mobile number or email
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                    {looksLikeEmail ? (
                      <Mail className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Smartphone className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <input
                    id="mob-cust-lookup"
                    type="text"
                    required
                    autoFocus={!props.embedded}
                    autoComplete="username"
                    inputMode={looksLikeEmail ? 'email' : 'text'}
                    value={props.lookupInput}
                    onChange={(e) => props.onLookupInputChange(e.target.value)}
                    placeholder="98640 00000 or you@email.com"
                    className={`${mobileFieldClass} min-h-[54px] pl-12 pr-4 font-medium`}
                  />
                </div>
              </div>

              {props.error && (
                <ErrorBanner message={props.error} onDismiss={props.onClearError} />
              )}

              <button
                type="submit"
                disabled={props.lookupLoading}
                className="group gb-auth-cta w-full min-h-[52px] rounded-2xl px-6 text-[15px] font-bold text-white flex items-center justify-center gap-2 disabled:opacity-65 disabled:cursor-not-allowed"
              >
                {props.lookupLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Checking account…</span>
                  </>
                ) : (
                  <>
                    <span>Next</span>
                    <ArrowRight
                      className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-0.5 group-active:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>

              {props.firebaseEnabled && (
                <div className="space-y-4 pt-1">
                  <div className="flex items-center gap-3 text-[12px] font-medium text-slate-400">
                    <span className="h-px flex-1 bg-slate-200/80" />
                    <span>or</span>
                    <span className="h-px flex-1 bg-slate-200/80" />
                  </div>

                  <button
                    type="button"
                    disabled={props.googleLoading || props.lookupLoading}
                    onClick={props.onGoogleSignIn}
                    className="gb-auth-google-btn w-full min-h-[52px] rounded-2xl border border-slate-200/90 bg-white px-5 text-[15px] font-semibold text-[#0F172A] flex items-center justify-center gap-3 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {props.googleLoading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin text-[#0F2342]" aria-hidden="true" />
                        <span>Connecting Google…</span>
                      </>
                    ) : (
                      <>
                        <GoogleLogoMark />
                        <span>Continue with Google</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {props.dataMode === 'demo' && props.demoHints && (
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/75 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900">
                  <span className="min-w-0 truncate">
                    Preview: <code className="font-mono">{props.demoHints.customerEmail}</code>
                  </span>
                  <button
                    type="button"
                    onClick={props.onFillDemoLogin}
                    className="shrink-0 min-h-[36px] font-bold text-[#0F2342] underline underline-offset-2"
                  >
                    Autofill
                  </button>
                </div>
              )}
            </form>

            {/* Quiet footer links */}
            <div className="pt-8 space-y-4">
              <p className="flex items-center justify-center gap-1.5 text-[12px] text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Secure sign-in for verified GharBondhu accounts</span>
              </p>

              {!props.embedded && (
                <div className="border-t border-slate-100 pt-4 flex items-center justify-between gap-3 text-[13px]">
                  <button
                    type="button"
                    onClick={props.onOpenProviderRegister}
                    className="min-h-[44px] font-semibold text-[#EA580C] hover:text-[#C2410C]"
                  >
                    {t('nav.becomeProvider')}
                  </button>
                  <button
                    type="button"
                    onClick={props.onOpenProfessionalPortal}
                    className="min-h-[44px] font-semibold text-[#0F2342] hover:underline"
                  >
                    {t('nav.portalLogin')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2A: Account Found → Choice Toggle Cards for Password or OTP */}
        {effectiveStep === 'login' && (
          <div className="flex-1 flex flex-col space-y-5 gb-step-swap">
            {/* Verified identifier row */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500">Account found</p>
                <p className="text-[14px] font-bold text-[#0F2342] truncate">{identifierDisplay}</p>
              </div>
              <button
                type="button"
                onClick={props.onResetToLookup}
                className="shrink-0 min-h-[38px] rounded-xl px-3 text-[13px] font-semibold text-[#EA580C] hover:bg-orange-50 transition-colors"
              >
                Change
              </button>
            </div>

            {/* Interactive Choice Toggle Cards: Password or OTP */}
            <div className="grid grid-cols-2 gap-3" role="group" aria-label="Sign-in method">
              <button
                type="button"
                aria-pressed={props.loginMethod === 'password'}
                onClick={() => {
                  props.onLoginMethodChange('password');
                  props.onToggleForgotOpen(false);
                }}
                className={`relative min-h-[78px] rounded-2xl border p-3.5 text-left transition-all duration-150 active:scale-[0.98] ${
                  props.loginMethod === 'password'
                    ? 'border-[#0F2342] bg-[#0F2342]/[0.04] ring-1 ring-[#0F2342] shadow-[0_6px_16px_-10px_rgba(15,35,66,0.35)]'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                      props.loginMethod === 'password'
                        ? 'bg-[#0F2342] text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {props.loginMethod === 'password' && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#EA580C] text-white">
                      <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <p className="mt-2 text-[14px] font-bold text-[#0F2342]">Password</p>
              </button>

              <button
                type="button"
                disabled={!otpAvailableForAccount}
                aria-pressed={props.loginMethod === 'otp' && otpAvailableForAccount}
                onClick={() => {
                  if (!otpAvailableForAccount) return;
                  props.onLoginMethodChange('otp');
                  props.onToggleForgotOpen(false);
                }}
                className={`relative min-h-[78px] rounded-2xl border p-3.5 text-left transition-all duration-150 ${
                  !otpAvailableForAccount
                    ? 'cursor-not-allowed border-slate-200/80 bg-slate-50/80 opacity-60'
                    : props.loginMethod === 'otp'
                      ? 'border-[#0F2342] bg-[#0F2342]/[0.04] ring-1 ring-[#0F2342] shadow-[0_6px_16px_-10px_rgba(15,35,66,0.35)] active:scale-[0.98]'
                      : 'border-slate-200 bg-white hover:border-slate-300 active:scale-[0.98]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                      props.loginMethod === 'otp' && otpAvailableForAccount
                        ? 'bg-[#0F2342] text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {props.loginMethod === 'otp' && otpAvailableForAccount && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#EA580C] text-white">
                      <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <p className="mt-2 text-[14px] font-bold text-[#0F2342]">Mobile OTP</p>
                {!otpAvailableForAccount && (
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {!props.anyOtpEnabled ? 'Not configured' : 'Use mobile no.'}
                  </p>
                )}
              </button>
            </div>

            {props.infoNotice && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900">
                {props.infoNotice}
              </div>
            )}

            {/* OTP Login Panel */}
            {props.loginMethod === 'otp' && otpAvailableForAccount ? (
              <form onSubmit={props.onConfirmLoginOtp} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="mob-login-phone" className="block text-[13px] font-semibold text-[#0F2342] pl-0.5">
                    Registered mobile number
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="mob-login-phone"
                      type="tel"
                      required
                      value={props.loginPhone}
                      onChange={(e) => props.onLoginPhoneChange(e.target.value)}
                      placeholder="+91 98640 00000"
                      className={`${mobileFieldClass} px-4 font-medium`}
                    />
                    <button
                      type="button"
                      disabled={props.otpSending}
                      onClick={props.onSendLoginOtp}
                      className="gb-auth-navy-cta shrink-0 min-h-[52px] rounded-2xl px-4 text-[13px] font-bold text-white whitespace-nowrap disabled:opacity-60"
                    >
                      {props.otpSending
                        ? 'Sending…'
                        : props.loginOtpSession || props.smsLoginChallengeId
                          ? 'Resend'
                          : 'Send OTP'}
                    </button>
                  </div>
                </div>

                {(props.loginOtpSession || props.smsLoginChallengeId) && (
                  <div className="space-y-2 gb-step-swap">
                    <label htmlFor="mob-login-otp" className="block text-[13px] font-semibold text-[#0F2342] pl-0.5">
                      Enter 6-digit SMS OTP
                    </label>
                    <input
                      id="mob-login-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={props.loginOtpInput}
                      onChange={(e) => props.onLoginOtpInputChange(e.target.value.replace(/\D/g, ''))}
                      placeholder="• • • • • •"
                      className={`${mobileFieldClass} px-4 text-center font-mono text-lg font-bold tracking-[0.4em] tabular-nums`}
                    />
                  </div>
                )}

                {props.error && (
                  <ErrorBanner message={props.error} onDismiss={props.onClearError} />
                )}

                {(props.loginOtpSession || props.smsLoginChallengeId) && (
                  <button
                    type="submit"
                    disabled={props.loading || props.loginOtpInput.length < 6}
                    className="group gb-auth-cta w-full min-h-[52px] rounded-2xl px-6 text-[15px] font-bold text-white flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {props.loading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                        <span>Verifying…</span>
                      </>
                    ) : (
                      <>
                        <span>Verify &amp; Sign In</span>
                        <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
              </form>
            ) : (
              /* Password Login Panel */
              <form onSubmit={props.onSubmitForm} className="space-y-4">
                {!props.forgotOpen ? (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 pl-0.5">
                        <label htmlFor="mob-login-password" className="text-[13px] font-semibold text-[#0F2342]">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => props.onToggleForgotOpen(true)}
                          className="text-[12px] font-semibold text-[#EA580C] hover:underline py-1"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                          <Lock className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <input
                          id="mob-login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoFocus
                          autoComplete="current-password"
                          minLength={6}
                          value={props.password}
                          onChange={(e) => props.onPasswordChange(e.target.value)}
                          placeholder="Enter your password"
                          className={`${mobileFieldClass} pl-12 pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:text-[#0F2342] hover:bg-slate-100/80 transition-colors"
                        >
                          {showPassword ? (
                            <EyeOff className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <Eye className="h-5 w-5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {props.error && (
                      <ErrorBanner message={props.error} onDismiss={props.onClearError} />
                    )}

                    <button
                      type="submit"
                      disabled={props.loading}
                      className="group gb-auth-cta w-full min-h-[52px] rounded-2xl px-6 text-[15px] font-bold text-white flex items-center justify-center gap-2 disabled:opacity-65"
                    >
                      {props.loading ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                          <span>Signing in…</span>
                        </>
                      ) : (
                        <>
                          <span>Sign In</span>
                          <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  /* Inline Forgot Password Drawer */
                  <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3.5 gb-step-swap">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[14px] font-bold text-[#0F2342]">Reset Password via OTP</p>
                      <button
                        type="button"
                        onClick={() => props.onToggleForgotOpen(false)}
                        className="text-[12px] font-semibold text-slate-600 hover:text-[#0F2342] py-1"
                      >
                        Back
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <input
                        id="mob-forgot-phone"
                        type="tel"
                        value={props.forgotPhone}
                        onChange={(e) => props.onForgotPhoneChange(e.target.value)}
                        placeholder="+91 98640 00000"
                        className={`${mobileFieldClass} bg-white px-3.5`}
                      />
                      <button
                        type="button"
                        disabled={props.forgotBusy || !props.forgotPhone.trim()}
                        onClick={props.onSendForgotOtp}
                        className="gb-auth-navy-cta shrink-0 min-h-[52px] rounded-2xl px-4 text-[13px] font-bold text-white whitespace-nowrap disabled:opacity-60"
                      >
                        {props.forgotBusy
                          ? 'Sending…'
                          : props.forgotOtpSession || props.forgotSmsChallengeId
                            ? 'Resend'
                            : 'Send OTP'}
                      </button>
                    </div>

                    {(props.forgotOtpSession || props.forgotSmsChallengeId) && (
                      <div className="space-y-3">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={props.forgotOtp}
                          onChange={(e) => props.onForgotOtpChange(e.target.value.replace(/\D/g, ''))}
                          placeholder="6-digit OTP"
                          className={`${mobileFieldClass} bg-white px-4 font-mono text-base tracking-[0.3em] tabular-nums`}
                        />
                        <input
                          type="password"
                          minLength={8}
                          value={props.forgotNewPassword}
                          onChange={(e) => props.onForgotNewPasswordChange(e.target.value)}
                          placeholder="New password (min 8 chars)"
                          className={`${mobileFieldClass} bg-white px-4`}
                        />
                      </div>
                    )}

                    {props.forgotSuccess && (
                      <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                        {props.forgotSuccess}
                      </p>
                    )}
                    {props.forgotError && (
                      <ErrorBanner message={props.forgotError} onDismiss={props.onClearForgotError} />
                    )}

                    {(props.forgotOtpSession || props.forgotSmsChallengeId) && (
                      <button
                        type="button"
                        disabled={props.forgotBusy || props.forgotOtp.length < 6 || props.forgotNewPassword.length < 8}
                        onClick={props.onCompleteForgotReset}
                        className="gb-auth-cta w-full min-h-[48px] rounded-2xl px-5 text-[14px] font-bold text-white disabled:opacity-60"
                      >
                        {props.forgotBusy ? 'Updating…' : 'Verify OTP & Reset Password'}
                      </button>
                    )}
                  </div>
                )}
              </form>
            )}

            {props.dataMode === 'demo' && props.demoHints && (
              <div className="mt-auto pt-4">
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/75 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900">
                  <span className="truncate">
                    Preview: <code className="font-mono">{props.demoHints.customerEmail}</code>
                  </span>
                  <button
                    type="button"
                    onClick={props.onFillDemoLogin}
                    className="shrink-0 font-bold text-[#0F2342] underline"
                  >
                    Autofill
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2B: Account Not Found → Direct Inline Signup Fields */}
        {effectiveStep === 'register' && (
          <form onSubmit={props.onSubmitForm} className="flex-1 flex flex-col space-y-4 gb-step-swap">
            {!props.pendingGoogleToken && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-orange-200/80 bg-orange-50/65 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#C2410C]">New customer signup</p>
                  <p className="text-[13px] font-bold text-[#0F2342] truncate">
                    {identifierDisplay || 'Complete your details below'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={props.onResetToLookup}
                  className="shrink-0 min-h-[38px] rounded-xl px-3 text-[13px] font-semibold text-[#0F2342] hover:bg-white/80 transition-colors"
                >
                  Change
                </button>
              </div>
            )}

            {props.infoNotice && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900">
                {props.infoNotice}
              </div>
            )}

            {/* Full Name */}
            <div className="space-y-1.5">
              <label htmlFor="mob-reg-name" className="block text-[13px] font-semibold text-[#0F2342] pl-0.5">
                Full name
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                  <User className="h-5 w-5" aria-hidden="true" />
                </span>
                <input
                  id="mob-reg-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={props.fullName}
                  onChange={(e) => props.onFullNameChange(e.target.value)}
                  placeholder="Your full name"
                  className={`${mobileFieldClass} pl-12 pr-4`}
                />
              </div>
            </div>

            {/* Mobile Number (+ inline OTP verification when active) */}
            <div className="space-y-2">
              <label htmlFor="mob-reg-phone" className="block text-[13px] font-semibold text-[#0F2342] pl-0.5">
                Mobile number
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                    <Smartphone className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <input
                    id="mob-reg-phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={props.phone}
                    onChange={(e) => props.onPhoneChange(e.target.value)}
                    placeholder="+91 98640 00000"
                    className={`${mobileFieldClass} pl-12 pr-3`}
                  />
                </div>
                {props.anyOtpEnabled &&
                  (props.firebasePhoneIdToken || props.smsRegToken ? (
                    <span className="inline-flex items-center gap-1 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 shrink-0">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Verified
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={props.otpSending}
                      onClick={props.onSendRegisterOtp}
                      className="gb-auth-navy-cta shrink-0 min-h-[52px] rounded-2xl px-4 text-[13px] font-bold text-white whitespace-nowrap disabled:opacity-60"
                    >
                      {props.otpSending ? 'Sending…' : 'Verify'}
                    </button>
                  ))}
              </div>

              {(props.otpSession || props.smsRegChallengeId) &&
                !props.firebasePhoneIdToken &&
                !props.smsRegToken && (
                  <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5 gb-step-swap">
                    <p className="text-xs text-slate-600">
                      Enter the 6-digit OTP sent to{' '}
                      <strong className="font-mono text-[#0F2342]">
                        {props.otpSession?.e164Phone || props.phone}
                      </strong>
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={props.otpInput}
                        onChange={(e) => props.onOtpInputChange(e.target.value.replace(/\D/g, ''))}
                        placeholder="6-digit OTP"
                        className={`${mobileFieldClass} bg-white px-3.5 font-mono text-base tracking-[0.3em] tabular-nums`}
                      />
                      <button
                        type="button"
                        disabled={props.otpVerifying || props.otpInput.length < 6}
                        onClick={props.onConfirmRegisterOtp}
                        className="gb-auth-navy-cta shrink-0 min-h-[52px] rounded-2xl px-4 text-[13px] font-bold text-white disabled:opacity-60"
                      >
                        {props.otpVerifying ? 'Checking…' : 'Confirm'}
                      </button>
                    </div>
                  </div>
                )}
            </div>

            {!props.pendingGoogleToken && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="mob-reg-email" className="block text-[13px] font-semibold text-[#0F2342] pl-0.5">
                    Email address <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                      <Mail className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <input
                      id="mob-reg-email"
                      type="email"
                      autoComplete="email"
                      value={props.emailOptional}
                      onChange={(e) => props.onEmailOptionalChange(e.target.value)}
                      placeholder="you@example.com"
                      className={`${mobileFieldClass} pl-12 pr-4`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mob-reg-password" className="block text-[13px] font-semibold text-[#0F2342] pl-0.5">
                    Create password
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                      <Lock className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <input
                      id="mob-reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      minLength={8}
                      value={props.password}
                      onChange={(e) => props.onPasswordChange(e.target.value)}
                      placeholder="Min 8 chars, letters + numbers"
                      className={`${mobileFieldClass} pl-12 pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:text-[#0F2342] hover:bg-slate-100/80"
                    >
                      {showPassword ? (
                        <EyeOff className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-5 w-5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* City */}
            <div className="space-y-1.5">
              <label htmlFor="mob-reg-city" className="block text-[13px] font-semibold text-[#0F2342] pl-0.5">
                Primary city
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                </span>
                <select
                  id="mob-reg-city"
                  value={props.city}
                  onChange={(e) => props.onCityChange(e.target.value)}
                  className={`${mobileFieldClass} pl-12 pr-4`}
                >
                  {props.cities.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}, {c.stateName}
                    </option>
                  ))}
                  <option value="Other">Other City</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-3 text-[13px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={props.isNri}
                onChange={(e) => props.onIsNriChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0F2342] focus:ring-[#0F2342]"
              />
              <span>{t('auth.nriCheckbox')}</span>
            </label>

            {props.error && (
              <ErrorBanner message={props.error} onDismiss={props.onClearError} />
            )}

            {!props.pendingGoogleToken && (
              <button
                type="submit"
                disabled={props.loading}
                className="group gb-auth-cta w-full min-h-[52px] rounded-2xl px-6 text-[15px] font-bold text-white flex items-center justify-center gap-2 disabled:opacity-65 mt-2"
              >
                {props.loading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Creating account…</span>
                  </>
                ) : (
                  <>
                    <span>Create Account</span>
                    <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </>
                )}
              </button>
            )}
          </form>
        )}
      </main>
    </div>
  );
};
