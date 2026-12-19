import React, { useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, UserPlus, Wrench } from 'lucide-react';
import type { SafeUser } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { BrandMark } from './ui/Primitives.tsx';

type AuthMode = 'login' | 'register' | 'partner' | 'admin-setup';
type LoginPortalRole = 'customer' | 'partner' | 'admin';

interface AuthViewProps {
  dataMode: 'live' | 'demo';
  adminSetupRequired: boolean;
  adminSetupTokenRequired?: boolean;
  initialMode?: AuthMode;
  demoHints?: { customerEmail: string; partnerEmail: string; note: string };
  onAuthenticated: (user: SafeUser) => void;
  onBack: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  dataMode,
  adminSetupRequired,
  adminSetupTokenRequired = false,
  initialMode = 'login',
  demoHints,
  onAuthenticated,
  onBack,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [loginRole, setLoginRole] = useState<LoginPortalRole>('customer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');

  // Registration state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Dibrugarh');
  const [isNri, setIsNri] = useState(false);

  // Partner fields
  const [primarySkill, setPrimarySkill] = useState('Property Inspection & Maintenance');
  const [experienceYears, setExperienceYears] = useState('3');
  const [serviceArea, setServiceArea] = useState('Chowkidinghee, Milan Nagar, Graham Bazar');
  const [idProofType, setIdProofType] = useState<'Aadhaar' | 'PAN' | 'Voter ID' | 'Driving Licence'>('Aadhaar');
  const [idProofLast4, setIdProofLast4] = useState('');
  const [bio, setBio] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ user: SafeUser }>(`/api/auth/${loginRole}/login`, {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await apiFetch<{ user: SafeUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, phone, password, city, isNriOrOutstation: isNri }),
        });
        onAuthenticated(res.user);
      } else if (mode === 'partner') {
        const res = await apiFetch<{ user: SafeUser }>('/api/auth/partner-register', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            phone,
            password,
            primarySkill,
            experienceYears: Number(experienceYears),
            serviceArea,
            idProofType,
            idProofLast4,
            bio,
          }),
        });
        onAuthenticated(res.user);
      } else if (mode === 'admin-setup') {
        const res = await apiFetch<{ user: SafeUser }>('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            phone,
            password,
            ...(adminSetupTokenRequired ? { setupToken } : {}),
          }),
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0F2342] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to GharSathi
        </button>
        <BrandMark />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          {/* Left brand column */}
          <div className="lg:col-span-5 bg-[#0F2342] text-white p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-orange-300">Dibrugarh, Assam</p>
              <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold leading-tight text-balance">
                Your Property. Our Responsibility.
              </h1>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                Manage inspections, repairs, monthly watch plans, and partner assignments from one accountable portal.
              </p>

              <ul className="mt-8 space-y-4 text-sm text-slate-200">
                <li className="flex items-start gap-3">
                  <ShieldCheck className="h-4 w-4 text-[#EA580C] mt-0.5 shrink-0" />
                  <span>Role-isolated dashboards enforced on the backend.</span>
                </li>
                <li className="flex items-start gap-3">
                  <KeyRound className="h-4 w-4 text-[#EA580C] mt-0.5 shrink-0" />
                  <span>Passwords hashed with bcrypt and HTTP-only cookie sessions.</span>
                </li>
                <li className="flex items-start gap-3">
                  <Wrench className="h-4 w-4 text-[#EA580C] mt-0.5 shrink-0" />
                  <span>Service partners verified by Admin before job assignment.</span>
                </li>
              </ul>
            </div>

            {dataMode === 'demo' && demoHints && (
              <div className="mt-8 rounded-lg border border-white/15 bg-white/5 p-4 text-xs text-slate-200">
                <p className="font-semibold text-orange-300">Preview Sample Accounts</p>
                <p className="mt-1 text-slate-300">Click below to fill demo sign-in credentials (password: <code className="font-mono text-white">Demo@1234</code>).</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setLoginRole('customer');
                      setEmail(demoHints.customerEmail);
                      setPassword('Demo@1234');
                      setError('');
                    }}
                    className="rounded-md border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                  >
                    Fill Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setLoginRole('partner');
                      setEmail(demoHints.partnerEmail);
                      setPassword('Demo@1234');
                      setError('');
                    }}
                    className="rounded-md border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                  >
                    Fill Partner
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right form column */}
          <div className="lg:col-span-7 p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => { setMode('login'); setError(''); }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-[#0F2342] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => { setMode('register'); setError(''); }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-white text-[#0F2342] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Customer Sign Up
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'partner'}
                onClick={() => { setMode('partner'); setError(''); }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'partner' ? 'bg-white text-[#0F2342] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Join as Partner
              </button>
              {adminSetupRequired && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'admin-setup'}
                  onClick={() => { setMode('admin-setup'); setError(''); }}
                  className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === 'admin-setup' ? 'bg-[#0F2342] text-white shadow-sm' : 'text-[#EA580C] hover:text-[#C2410C]'
                  }`}
                >
                  Admin Setup
                </button>
              )}
            </div>

            <div className="mt-6">
              <h2 className="font-display text-xl font-bold text-[#0F2342]">
                {mode === 'login' &&
                  (loginRole === 'customer'
                    ? 'Customer Sign In'
                    : loginRole === 'partner'
                      ? 'Service Partner Sign In'
                      : 'Administrator Sign In')}
                {mode === 'register' && 'Create a homeowner account'}
                {mode === 'partner' && 'Apply as a Dibrugarh service partner'}
                {mode === 'admin-setup' && 'One-time administrator setup'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {mode === 'login' && 'Select your portal and enter your email and password.'}
                {mode === 'register' && 'Register properties, book trusted home services, and track reports.'}
                {mode === 'partner' && 'Partner accounts require admin verification before receiving jobs.'}
                {mode === 'admin-setup' && 'No administrator exists yet. Public admin registration is disabled; this one-time setup locks immediately afterward.'}
              </p>
            </div>

            {mode === 'login' && (
              <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Select login portal">
                {([
                  { id: 'customer', label: 'Customer' },
                  { id: 'partner', label: 'Partner' },
                  { id: 'admin', label: 'Administrator' },
                ] as const).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={loginRole === item.id}
                    onClick={() => { setLoginRole(item.id); setError(''); }}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      loginRole === item.id
                        ? 'border-[#0F2342] bg-[#0F2342] text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                {error}
              </div>
            )}

            <form onSubmit={submit} className="mt-5 space-y-4">
              {mode !== 'login' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Pranab Das"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98640 00000"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={mode === 'login' ? 6 : mode === 'admin-setup' ? 10 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'login'
                        ? 'Enter password'
                        : mode === 'admin-setup'
                          ? 'Min 10 chars (A-Z, a-z, 0-9)'
                          : 'Min 8 chars (letter + number)'
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                  />
                </div>
              </div>

              {mode === 'admin-setup' && adminSetupTokenRequired && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">One-Time Setup Token</label>
                  <input
                    type="password"
                    required
                    value={setupToken}
                    onChange={(e) => setSetupToken(e.target.value)}
                    placeholder="Enter ADMIN_SETUP_TOKEN from server environment"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                  />
                </div>
              )}

              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Current City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isNri}
                      onChange={(e) => setIsNri(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#EA580C] focus:ring-[#EA580C]"
                    />
                    Living outside Dibrugarh / NRI owner
                  </label>
                </div>
              )}

              {mode === 'partner' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Skill</label>
                      <input
                        type="text"
                        required
                        value={primarySkill}
                        onChange={(e) => setPrimarySkill(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Years of Experience</label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        required
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">ID Proof Type</label>
                      <select
                        value={idProofType}
                        onChange={(e) => setIdProofType(e.target.value as typeof idProofType)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none"
                      >
                        <option value="Aadhaar">Aadhaar</option>
                        <option value="PAN">PAN</option>
                        <option value="Voter ID">Voter ID</option>
                        <option value="Driving Licence">Driving Licence</option>
                      </select>
                    </div>
                    <div className="sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Last 4 Characters</label>
                      <input
                        type="text"
                        required
                        maxLength={8}
                        value={idProofLast4}
                        onChange={(e) => setIdProofLast4(e.target.value)}
                        placeholder="e.g. 4821"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono focus:border-[#0F2342] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Dibrugarh Areas</label>
                      <input
                        type="text"
                        required
                        value={serviceArea}
                        onChange={(e) => setServiceArea(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0F2342] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Brief Experience Note</label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Tools available, languages spoken, past residential work..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2342] focus:outline-none"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#EA580C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-60 transition-colors"
              >
                {mode === 'register' && <UserPlus className="h-4 w-4" aria-hidden="true" />}
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? loginRole === 'customer'
                      ? 'Sign In as Customer'
                      : loginRole === 'partner'
                        ? 'Sign In as Partner'
                        : 'Sign In as Administrator'
                    : mode === 'register'
                      ? 'Create Customer Account'
                      : mode === 'partner'
                        ? 'Submit Partner Application'
                        : 'Create Administrator Account'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
