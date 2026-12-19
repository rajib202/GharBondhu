import React, { useMemo, useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, Upload, UserPlus, Wrench } from 'lucide-react';
import type { CityRecord, SafeUser, ServiceRecord } from '../shared/types.ts';
import { apiFetch, uploadSinglePhoto } from '../lib/api.ts';
import { BrandMark } from './ui/Primitives.tsx';

type AuthMode = 'login' | 'register' | 'partner' | 'admin-setup';
type LoginPortalRole = 'customer' | 'partner' | 'admin';

interface AuthViewProps {
  dataMode: 'live' | 'demo';
  cities: CityRecord[];
  services: ServiceRecord[];
  defaultCityId: number | null;
  adminSetupRequired: boolean;
  adminSetupTokenRequired?: boolean;
  initialMode?: AuthMode;
  demoHints?: { customerEmail: string; partnerEmail: string; cityAdminEmail?: string; note: string };
  onAuthenticated: (user: SafeUser) => void;
  onBack: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  dataMode,
  cities,
  services,
  defaultCityId,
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
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState('');

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');

  // Common registration state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState(cities.find((c) => c.id === defaultCityId)?.name || 'Dibrugarh');
  const [isNri, setIsNri] = useState(false);

  // Extended Service Provider fields
  const [selectedCityId, setSelectedCityId] = useState<number>(defaultCityId || cities[0]?.id || 1);
  const [selectedAreaIds, setSelectedAreaIds] = useState<number[]>([]);
  const [selectedServiceIds, setSelectedServiceIds] = useState<number[]>([]);
  const [primarySkill, setPrimarySkill] = useState('Property Inspection & Home Maintenance');
  const [experienceYears, setExperienceYears] = useState('3');
  const [idProofType, setIdProofType] = useState<'Aadhaar' | 'PAN' | 'Voter ID' | 'Driving Licence'>('Aadhaar');
  const [idProofLast4, setIdProofLast4] = useState('');
  const [bio, setBio] = useState('');
  const [workingHours, setWorkingHours] = useState('08:00 - 19:00');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankAccountLast4, setBankAccountLast4] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);

  const activeCity = useMemo(
    () => cities.find((c) => c.id === selectedCityId) || cities[0] || null,
    [cities, selectedCityId]
  );

  const toggleArea = (areaId: number) => {
    setSelectedAreaIds((prev) => (prev.includes(areaId) ? prev.filter((id) => id !== areaId) : [...prev, areaId]));
  };

  const toggleService = (svcId: number) => {
    setSelectedServiceIds((prev) => (prev.includes(svcId) ? prev.filter((id) => id !== svcId) : [...prev, svcId]));
  };

  const handlePhotoUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingPhoto(true);
    setError('');
    try {
      const url = await uploadSinglePhoto(file);
      setProfilePhotoUrl(url);
    } catch {
      // Allow registration without photo if user isn't authenticated yet
      setError('Profile photos can also be uploaded from your provider dashboard right after sign-up.');
    } finally {
      setUploadingPhoto(false);
    }
  };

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
        if (!activeCity) throw new Error('Please choose a city.');
        const areaNames = activeCity.areas
          .filter((a) => selectedAreaIds.includes(a.id))
          .map((a) => a.name)
          .join(', ');
        const res = await apiFetch<{ user: SafeUser }>('/api/auth/partner-register', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            phone,
            password,
            primarySkill,
            experienceYears: Number(experienceYears),
            cityId: activeCity.id,
            serviceAreaIds: selectedAreaIds,
            serviceIds: selectedServiceIds,
            serviceArea: areaNames || `${activeCity.name} Local Areas`,
            idProofType,
            idProofLast4,
            bio,
            workingHours,
            bankAccountName: bankAccountName || fullName,
            bankAccountLast4,
            ifscCode,
            upiId,
            profilePhotoUrl,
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
          Back to GharBondhu
        </button>
        <BrandMark />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          {/* Left brand panel */}
          <div className="lg:col-span-4 bg-[#0F2342] text-white p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-orange-300">Multi-City Marketplace · Assam, India</p>
              <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold leading-tight text-balance">
                Your City. Your Services. Your Trusted Partner.
              </h1>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                Connect with verified local professionals across Dibrugarh, Guwahati, Jorhat, Tinsukia, Sivasagar, Tezpur, and Nagaon.
              </p>

              <ul className="mt-8 space-y-4 text-sm text-slate-200">
                <li className="flex items-start gap-3">
                  <ShieldCheck className="h-4 w-4 text-[#EA580C] mt-0.5 shrink-0" />
                  <span>Strict backend role isolation for Customers, Providers, City Admins &amp; Super Admins.</span>
                </li>
                <li className="flex items-start gap-3">
                  <KeyRound className="h-4 w-4 text-[#EA580C] mt-0.5 shrink-0" />
                  <span>bcrypt password hashing with HTTP-only session cookies.</span>
                </li>
                <li className="flex items-start gap-3">
                  <Wrench className="h-4 w-4 text-[#EA580C] mt-0.5 shrink-0" />
                  <span>Local providers approved by city and service area before receiving jobs.</span>
                </li>
              </ul>
            </div>

            {dataMode === 'demo' && demoHints && (
              <div className="mt-8 rounded-lg border border-white/15 bg-white/5 p-4 text-xs text-slate-200">
                <p className="font-semibold text-orange-300">Preview Sample Accounts</p>
                <p className="mt-1 text-slate-300">
                  Password: <code className="font-mono text-white">Demo@1234</code>
                </p>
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
                    Customer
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
                    Provider
                  </button>
                  {demoHints.cityAdminEmail && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setLoginRole('admin');
                        setEmail(demoHints.cityAdminEmail!);
                        setPassword('Demo@1234');
                        setError('');
                      }}
                      className="rounded-md border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      Guwahati Admin
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right form panel */}
          <div className="lg:col-span-8 p-6 sm:p-8 max-h-[88vh] overflow-y-auto">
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
                Join as Provider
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
                      ? 'Service Provider Sign In'
                      : 'Admin & City Admin Sign In')}
                {mode === 'register' && 'Create a GharBondhu account'}
                {mode === 'partner' && 'Register as a verified local service provider'}
                {mode === 'admin-setup' && 'One-time Super Admin setup'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {mode === 'login' && 'Select your portal and enter your email and password.'}
                {mode === 'register' && 'Book trusted local services and manage multiple properties in one place.'}
                {mode === 'partner' && 'Choose your city, neighborhoods, and services. City or Super Admin approves every provider before going live.'}
                {mode === 'admin-setup' && 'Permanently locked once the first Super Administrator is created.'}
              </p>
            </div>

            <form onSubmit={submit} className="mt-5 space-y-4">
              {mode === 'login' && (
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { key: 'customer', label: 'Customer' },
                    { key: 'partner', label: 'Provider' },
                    { key: 'admin', label: 'Admin / City' },
                  ] as const).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => { setLoginRole(item.key); setError(''); }}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                        loginRole === item.key
                          ? 'border-[#0F2342] bg-[#0F2342] text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              {mode !== 'login' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    Full Name
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Mobile Number
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98640 00000"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                    />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-slate-700">
                  Email Address
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Password
                  <input
                    type="password"
                    required
                    minLength={mode === 'admin-setup' ? 10 : mode === 'login' ? 6 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? '••••••••' : 'Min 8 chars (letter + number)'}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2342] focus:outline-none focus:ring-2 focus:ring-[#0F2342]/15"
                  />
                </label>
              </div>

              {mode === 'admin-setup' && adminSetupTokenRequired && (
                <label className="block text-xs font-semibold text-slate-700">
                  One-time Setup Token
                  <input
                    type="password"
                    required
                    value={setupToken}
                    onChange={(e) => setSetupToken(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </label>
              )}

              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <label className="block text-xs font-semibold text-slate-700">
                    Your City
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {cities.map((c) => (
                        <option key={c.id} value={c.name}>{c.name}, {c.stateName}</option>
                      ))}
                      <option value="Other">Other City</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2">
                    <input type="checkbox" checked={isNri} onChange={(e) => setIsNri(e.target.checked)} className="rounded" />
                    I live outside this city (NRI / Outstation owner)
                  </label>
                </div>
              )}

              {mode === 'partner' && (
                <div className="space-y-4 border-t border-slate-200 pt-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="block text-xs font-semibold text-slate-700">
                      Operating City
                      <select
                        value={selectedCityId}
                        onChange={(e) => {
                          setSelectedCityId(Number(e.target.value));
                          setSelectedAreaIds([]);
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        {cities.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}, {c.stateName}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Experience (years)
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Working Hours
                      <input
                        type="text"
                        value={workingHours}
                        onChange={(e) => setWorkingHours(e.target.value)}
                        placeholder="08:00 - 19:00"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>

                  {activeCity && activeCity.areas.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-700 mb-1.5">
                        Service Areas in {activeCity.name} (select all you cover)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {activeCity.areas.map((area) => {
                          const checked = selectedAreaIds.includes(area.id);
                          return (
                            <button
                              key={area.id}
                              type="button"
                              onClick={() => toggleArea(area.id)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                checked
                                  ? 'border-[#EA580C] bg-[#FFF7ED] text-[#C2410C]'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {area.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-1.5">Services You Offer</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto rounded-lg border border-slate-200 p-2.5 bg-slate-50/60">
                      {services.map((svc) => (
                        <label key={svc.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedServiceIds.includes(svc.id)}
                            onChange={() => toggleService(svc.id)}
                            className="rounded"
                          />
                          <span className="truncate">{svc.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="block text-xs font-semibold text-slate-700 sm:col-span-1">
                      Primary Skill
                      <input
                        type="text"
                        required
                        value={primarySkill}
                        onChange={(e) => setPrimarySkill(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      ID Proof Type
                      <select
                        value={idProofType}
                        onChange={(e) => setIdProofType(e.target.value as 'Aadhaar' | 'PAN' | 'Voter ID' | 'Driving Licence')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        <option value="Aadhaar">Aadhaar</option>
                        <option value="PAN">PAN</option>
                        <option value="Voter ID">Voter ID</option>
                        <option value="Driving Licence">Driving Licence</option>
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      ID Last 4 Chars
                      <input
                        type="text"
                        required
                        minLength={4}
                        maxLength={8}
                        value={idProofLast4}
                        onChange={(e) => setIdProofLast4(e.target.value)}
                        placeholder="4821"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="block text-xs font-semibold text-slate-700">
                      Bank Account Last 4 (optional)
                      <input
                        type="text"
                        maxLength={6}
                        value={bankAccountLast4}
                        onChange={(e) => setBankAccountLast4(e.target.value)}
                        placeholder="4419"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      IFSC Code (optional)
                      <input
                        type="text"
                        maxLength={15}
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                        placeholder="SBIN0000067"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      UPI ID for Payouts
                      <input
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="name@upi"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block text-xs font-semibold text-slate-700">
                      Short Experience Summary
                      <textarea
                        rows={2}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Tell customers about your expertise and reliability..."
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <div className="text-xs font-semibold text-slate-700">
                      <span>Profile Photo (optional — can add later)</span>
                      <label className="mt-1 flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-xs font-medium text-slate-600 cursor-pointer hover:bg-slate-100">
                        <Upload className="h-4 w-4 text-[#EA580C]" />
                        {uploadingPhoto ? 'Uploading...' : profilePhotoUrl ? 'Photo uploaded' : 'Choose JPG / PNG'}
                        <input type="file" accept="image/*" className="sr-only" onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null)} />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#EA580C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-60 transition-colors"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : mode === 'partner'
                        ? 'Submit Provider Application'
                        : 'Create Super Admin'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
