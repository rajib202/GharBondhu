import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  CalendarPlus,
  ClipboardCheck,
  Copy,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Plus,
  Receipt,
  Repeat,
  Star,
  Upload,
  User,
} from 'lucide-react';
import type {
  BookingRecord,
  CatalogResponse,
  ComplaintRecord,
  InspectionReportRecord,
  InvoiceRecord,
  LocationPreference,
  NotificationRecord,
  PaymentMethod,
  PropertyRecord,
  SafeUser,
  ServiceRecord,
  SubscriptionRecord,
} from '../shared/types.ts';
import { apiFetch, formatDateShort, formatDateTimeShort, formatINR, uploadSinglePhoto } from '../lib/api.ts';
import { PWAInstallButton } from '../lib/pwa.tsx';
import { InspectionReportCard } from './InspectionReportView.tsx';
import { LocationTriggerButton } from './LocationSelector.tsx';
import { BrandMark, DemoModeNotice, EmptyState, Modal, SafeImage, StatusLabel, WhatsAppLink } from './ui/Primitives.tsx';

type CustomerTab =
  | 'overview'
  | 'properties'
  | 'book'
  | 'bookings'
  | 'plans'
  | 'inspections'
  | 'invoices'
  | 'support'
  | 'profile';

interface CustomerOverviewPayload {
  properties: PropertyRecord[];
  bookings: BookingRecord[];
  subscriptions: SubscriptionRecord[];
  inspections: InspectionReportRecord[];
  invoices: InvoiceRecord[];
  complaints: ComplaintRecord[];
  notifications: NotificationRecord[];
}

interface CustomerDashboardProps {
  user: SafeUser;
  catalog: CatalogResponse;
  location: LocationPreference | null;
  onOpenLocationModal: () => void;
  initialServiceId?: number | null;
  initialProviderId?: number | null;
  onUserUpdated: (user: SafeUser) => void;
  onLogout: () => void;
  onHome: () => void;
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  user,
  catalog,
  location,
  onOpenLocationModal,
  initialServiceId,
  initialProviderId,
  onUserUpdated,
  onLogout,
  onHome,
}) => {
  const [tab, setTab] = useState<CustomerTab>(initialServiceId ? 'book' : 'overview');
  const [data, setData] = useState<CustomerOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const defaultCity = useMemo(() => {
    if (location?.cityId) {
      return catalog.cities.find((c) => c.id === location.cityId) || catalog.cities[0];
    }
    return catalog.cities[0];
  }, [catalog.cities, location?.cityId]);

  // Property modal
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [propLabel, setPropLabel] = useState('');
  const [propType, setPropType] = useState<PropertyRecord['propertyType']>('independent_house');
  const [propArea, setPropArea] = useState('1400');
  const [propBeds, setPropBeds] = useState('3');
  const [propOcc, setPropOcc] = useState<PropertyRecord['occupancyStatus']>('vacant');
  const [propCityId, setPropCityId] = useState<string>(defaultCity ? String(defaultCity.id) : '');
  const [propServiceAreaId, setPropServiceAreaId] = useState<string>(
    location?.serviceAreaId ? String(location.serviceAreaId) : ''
  );
  const [propAddr, setPropAddr] = useState('');
  const [propLocality, setPropLocality] = useState(location?.serviceAreaName || defaultCity?.areas[0]?.name || '');
  const [propPin, setPropPin] = useState(location?.pincode || defaultCity?.areas[0]?.pincodes[0] || '');
  const [propNotes, setPropNotes] = useState('');
  const [propPhoto, setPropPhoto] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Booking form
  const [bookPropId, setBookPropId] = useState('');
  const [bookServiceId, setBookServiceId] = useState(initialServiceId ? String(initialServiceId) : '');
  const [bookProviderId, setBookProviderId] = useState(initialProviderId ? String(initialProviderId) : '');
  const [propertyCityCatalog, setPropertyCityCatalog] = useState<{ cityId: number; services: ServiceRecord[] } | null>(null);
  const [bookDate, setBookDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [bookSlot, setBookSlot] = useState('10:00 AM – 12:00 PM');
  const [bookNotes, setBookNotes] = useState('');

  // Payment modal
  const [payingInvoice, setPayingInvoice] = useState<InvoiceRecord | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi_manual');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Subscription modal
  const [subPlanId, setSubPlanId] = useState<number | null>(null);
  const [subPropId, setSubPropId] = useState('');
  const [subMethod, setSubMethod] = useState<PaymentMethod>('upi_manual');
  const [subRef, setSubRef] = useState('');

  // Booking review modal
  const [reviewBooking, setReviewBooking] = useState<BookingRecord | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Complaint form
  const [compSubject, setCompSubject] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [compBookingId, setCompBookingId] = useState('');

  // Profile form
  const [profName, setProfName] = useState(user.fullName);
  const [profPhone, setProfPhone] = useState(user.phone);
  const [profAddr, setProfAddr] = useState(user.customerProfile?.addressLine || '');
  const [profCity, setProfCity] = useState(user.customerProfile?.city || location?.cityName || 'Dibrugarh');
  const [profPin, setProfPin] = useState(user.customerProfile?.pincode || '');
  const [profEmergency, setProfEmergency] = useState(user.customerProfile?.emergencyContact || '');

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<CustomerOverviewPayload>('/api/customer/overview');
      setData(res);
      if (res.properties.length && !bookPropId) setBookPropId(String(res.properties[0].id));
      if (res.properties.length && !subPropId) setSubPropId(String(res.properties[0].id));
      if (catalog.services.length && !bookServiceId) {
        const firstAvailable = catalog.services.find((s) => s.isAvailableInCity !== false) || catalog.services[0];
        setBookServiceId(String(firstAvailable.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [bookPropId, bookServiceId, subPropId, catalog.services]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedPropCity = useMemo(
    () => catalog.cities.find((c) => String(c.id) === propCityId) || defaultCity,
    [catalog.cities, propCityId, defaultCity]
  );

  const selectedBookingProperty = useMemo(
    () => data?.properties.find((p) => String(p.id) === bookPropId) || null,
    [data?.properties, bookPropId]
  );

  const selectedBookingCityId = selectedBookingProperty?.cityId ?? null;
  const selectedBookingAreaId = selectedBookingProperty?.serviceAreaId ?? null;

  useEffect(() => {
    if (!selectedBookingCityId || selectedBookingCityId === (location?.cityId ?? null)) {
      setPropertyCityCatalog(null);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({ cityId: String(selectedBookingCityId) });
    if (selectedBookingAreaId) qs.set('serviceAreaId', String(selectedBookingAreaId));
    apiFetch<CatalogResponse>(`/api/catalog?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setPropertyCityCatalog({ cityId: selectedBookingCityId, services: res.services });
        }
      })
      .catch(() => {
        if (!cancelled) setPropertyCityCatalog(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBookingCityId, selectedBookingAreaId, location?.cityId]);

  const bookingServices = useMemo(() => {
    if (propertyCityCatalog && selectedBookingCityId === propertyCityCatalog.cityId) {
      return propertyCityCatalog.services;
    }
    return catalog.services;
  }, [propertyCityCatalog, selectedBookingCityId, catalog.services]);

  const selectedService = bookingServices.find((s) => String(s.id) === bookServiceId);

  const eligibleProviders = useMemo(() => {
    if (!selectedBookingProperty || !bookServiceId) return [];
    const sId = Number(bookServiceId);
    return catalog.providers.filter((pr) => {
      if (selectedBookingProperty.cityId && pr.cityId !== selectedBookingProperty.cityId) return false;
      if (!pr.serviceIds.includes(sId)) return false;
      if (
        selectedBookingProperty.serviceAreaName &&
        pr.approvedAreaNames.length > 0 &&
        !pr.approvedAreaNames.some((n) => n.toLowerCase() === selectedBookingProperty.serviceAreaName?.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [catalog.providers, selectedBookingProperty, bookServiceId]);

  const handlePropCityChange = (nextCityId: string) => {
    setPropCityId(nextCityId);
    const city = catalog.cities.find((c) => String(c.id) === nextCityId);
    const firstArea = city?.areas[0];
    setPropServiceAreaId(firstArea ? String(firstArea.id) : '');
    setPropLocality(firstArea?.name || '');
    setPropPin(firstArea?.pincodes[0] || '');
  };

  const handlePropAreaChange = (nextAreaId: string) => {
    setPropServiceAreaId(nextAreaId);
    const area = selectedPropCity?.areas.find((a) => String(a.id) === nextAreaId);
    if (area) {
      setPropLocality(area.name);
      if (area.pincodes[0]) setPropPin(area.pincodes[0]);
    }
  };

  const handlePropPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadSinglePhoto(file);
      setPropPhoto(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAddProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const city = catalog.cities.find((c) => String(c.id) === propCityId);
      await apiFetch('/api/customer/properties', {
        method: 'POST',
        body: JSON.stringify({
          label: propLabel,
          propertyType: propType,
          areaSqft: Number(propArea),
          bedrooms: Number(propBeds),
          occupancyStatus: propOcc,
          addressLine: propAddr,
          locality: propLocality,
          city: city?.name || 'Dibrugarh',
          cityId: city?.id ?? null,
          serviceAreaId: propServiceAreaId ? Number(propServiceAreaId) : null,
          pincode: propPin,
          notes: propNotes,
          photoUrl: propPhoto,
        }),
      });
      setShowAddProperty(false);
      setPropLabel('');
      setPropAddr('');
      setPropNotes('');
      setPropPhoto(null);
      showNotice('Property added successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add property.');
    }
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/customer/bookings', {
        method: 'POST',
        body: JSON.stringify({
          propertyId: Number(bookPropId),
          serviceId: Number(bookServiceId),
          preferredDate: bookDate,
          preferredSlot: bookSlot,
          customerNotes: bookNotes,
          preferredProviderId: bookProviderId ? Number(bookProviderId) : null,
        }),
      });
      setBookNotes('');
      setBookProviderId('');
      setTab('bookings');
      showNotice('Service request submitted. Pending confirmation.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed.');
    }
  };

  const handleCancelBooking = async (id: number) => {
    try {
      await apiFetch(`/api/customer/bookings/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Cancelled by homeowner' }),
      });
      showNotice('Booking cancelled.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel booking.');
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice) return;
    try {
      await apiFetch(`/api/customer/invoices/${payingInvoice.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ method: payMethod, utrOrReference: payRef, notes: payNotes }),
      });
      setPayingInvoice(null);
      setPayRef('');
      setPayNotes('');
      showNotice('Payment details submitted for admin verification.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit payment.');
    }
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subPlanId) return;
    try {
      await apiFetch('/api/customer/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          propertyId: Number(subPropId),
          planId: subPlanId,
          paymentMethod: subMethod,
          paymentReference: subRef,
        }),
      });
      setSubPlanId(null);
      setSubRef('');
      showNotice('Subscription requested. Activates after manual payment verification.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not subscribe.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewBooking) return;
    try {
      await apiFetch(`/api/customer/bookings/${reviewBooking.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      });
      setReviewBooking(null);
      setReviewComment('');
      showNotice('Thank you for rating your service. Your review is pending admin moderation before publishing.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit review.');
    }
  };

  const handleComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/customer/complaints', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: compBookingId ? Number(compBookingId) : null,
          subject: compSubject,
          description: compDesc,
        }),
      });
      setCompSubject('');
      setCompDesc('');
      setCompBookingId('');
      showNotice('Support request logged.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit support request.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: SafeUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: profName,
          phone: profPhone,
          addressLine: profAddr,
          city: profCity,
          pincode: profPin,
          emergencyContact: profEmergency,
        }),
      });
      onUserUpdated(res.user);
      showNotice('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/mark-read', { method: 'POST', body: '{}' });
    await loadData();
  };

  const unreadCount = data?.notifications.filter((n) => !n.isRead).length || 0;

  const navItems: { id: CustomerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'properties', label: 'Properties', icon: Building2 },
    { id: 'book', label: 'Book Service', icon: CalendarPlus },
    { id: 'bookings', label: 'Bookings', icon: FileText },
    { id: 'plans', label: 'Monthly Plans', icon: Repeat },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
    { id: 'invoices', label: 'Invoices', icon: Receipt },
    { id: 'support', label: 'Support', icon: HelpCircle },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const effectiveServicePrice = selectedService ? (selectedService.cityPrice ?? selectedService.basePrice) : 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <DemoModeNotice dataMode={catalog.dataMode} />

      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-slate-200 bg-[#0F2342] text-white sticky top-0 h-screen">
          <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
            <button type="button" onClick={onHome} className="text-left">
              <BrandMark tone="light" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active ? 'bg-[#EA580C] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="border-t border-white/10 p-4 space-y-3">
            <div className="text-xs">
              <p className="font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-slate-400 truncate">Customer · {user.email}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 h-16">
            <div className="flex items-center gap-3 min-w-0">
              <button type="button" onClick={onHome} className="lg:hidden shrink-0">
                <BrandMark />
              </button>
              <h1 className="font-display text-base sm:text-lg font-bold text-[#0F2342] truncate">
                {navItems.find((i) => i.id === tab)?.label}
              </h1>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <LocationTriggerButton location={location} onClick={onOpenLocationModal} />
              <div className="hidden sm:block">
                <PWAInstallButton variant="light" />
              </div>
              <WhatsAppLink
                phone={catalog.whatsappNumber}
                message={`Hello GharBondhu, I am ${user.fullName} and need assistance.`}
                label="WhatsApp"
              />
              <button
                type="button"
                onClick={onLogout}
                className="lg:hidden rounded-lg border border-slate-300 p-2 text-slate-700"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl p-4 sm:p-6 space-y-6">
            {toast && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                {toast}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-4">
                <span>{error}</span>
                <button type="button" onClick={() => setError('')} className="text-xs font-semibold underline">Dismiss</button>
              </div>
            )}

            {loading || !data ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />
                ))}
              </div>
            ) : (
              <>
                {tab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">My Properties</p>
                        <p className="mt-1 font-display text-2xl font-bold text-[#0F2342] tabular-nums">
                          {data.properties.length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Active Bookings</p>
                        <p className="mt-1 font-display text-2xl font-bold text-[#0F2342] tabular-nums">
                          {data.bookings.filter((b) => !['Completed', 'Cancelled', 'Rejected'].includes(b.status)).length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Inspection Reports</p>
                        <p className="mt-1 font-display text-2xl font-bold text-[#0F2342] tabular-nums">
                          {data.inspections.length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5">
                        <p className="text-xs text-slate-500">Pending Dues</p>
                        <p className="mt-1 font-mono text-xl font-bold text-[#EA580C] tabular-nums">
                          {formatINR(
                            data.invoices
                              .filter((i) => i.status === 'Unpaid' || i.status === 'Verification Pending')
                              .reduce((sum, i) => sum + i.totalAmount, 0)
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
                        <div className="flex items-center justify-between gap-4 mb-4">
                          <h2 className="font-display text-base font-bold text-[#0F2342]">Recent Bookings</h2>
                          <button type="button" onClick={() => setTab('book')} className="text-xs font-semibold text-[#EA580C] hover:underline">
                            + New Booking
                          </button>
                        </div>
                        {data.bookings.length === 0 ? (
                          <p className="text-sm text-slate-500 py-4">No bookings yet. Schedule your first visit anytime.</p>
                        ) : (
                          <div className="divide-y divide-slate-100">
                            {data.bookings.slice(0, 4).map((b) => (
                              <div key={b.id} className="py-3 flex items-center justify-between gap-4">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[#0F2342] truncate">{b.serviceName}</p>
                                  <p className="text-xs text-slate-500 truncate">
                                    {b.bookingCode} · {b.propertyLabel} · {b.cityName || ''} · {formatDateShort(b.preferredDate)}
                                  </p>
                                </div>
                                <StatusLabel status={b.status} />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
                        <div className="flex items-center justify-between gap-4 mb-4">
                          <h2 className="font-display text-base font-bold text-[#0F2342] inline-flex items-center gap-2">
                            <Bell className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
                            Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                          </h2>
                          {unreadCount > 0 && (
                            <button type="button" onClick={markAllRead} className="text-xs font-medium text-slate-500 hover:text-[#0F2342]">
                              Mark all read
                            </button>
                          )}
                        </div>
                        {data.notifications.length === 0 ? (
                          <p className="text-sm text-slate-500 py-4">You are all caught up.</p>
                        ) : (
                          <div className="space-y-3">
                            {data.notifications.slice(0, 5).map((n) => (
                              <div
                                key={n.id}
                                className={`rounded-lg border p-3 text-xs ${
                                  n.isRead ? 'border-slate-100 bg-slate-50/50 text-slate-600' : 'border-orange-200 bg-orange-50/40 text-slate-800'
                                }`}
                              >
                                <p className="font-semibold text-[#0F2342]">{n.title}</p>
                                <p className="mt-0.5">{n.message}</p>
                                <p className="mt-1 text-[11px] text-slate-400">{formatDateTimeShort(n.createdAt)}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {tab === 'properties' && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <p className="text-sm text-slate-600">
                        Manage homes, flats, commercial units, and vacant plots across active GharBondhu cities.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowAddProperty(true)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#EA580C] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#C2410C] whitespace-nowrap"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Add Property
                      </button>
                    </div>
                    {data.properties.length === 0 ? (
                      <EmptyState
                        title="No properties saved yet"
                        description="Add your first property in any active city to book inspections, repairs, cleaning, or monthly watch plans."
                        actionLabel="Add Property"
                        onAction={() => setShowAddProperty(true)}
                      />
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {data.properties.map((p) => (
                          <div key={p.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                            <div className="aspect-[16/9] bg-slate-100">
                              <SafeImage src={p.photoUrl} alt={p.label} className="h-full w-full object-cover" fallbackTitle={p.label} />
                            </div>
                            <div className="p-5">
                              <p className="text-xs text-slate-500">
                                {p.propertyType.replace('_', ' ')} · {p.areaSqft} sq ft · {p.occupancyStatus.replace('_', ' ')}
                              </p>
                              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2342]">{p.label}</h3>
                              <p className="mt-1 text-sm text-slate-600">
                                {p.addressLine}, {p.serviceAreaName || p.locality}, {p.city} – {p.pincode}
                              </p>
                              {p.notes && <p className="mt-2 text-xs text-slate-500 border-t border-slate-100 pt-2">{p.notes}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'book' && (
                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="font-display text-lg font-bold text-[#0F2342]">Book a Home Service or Inspection</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Select your saved property, choose a service available in that city, and optionally pick a preferred verified local professional.
                    </p>
                    {data.properties.length === 0 ? (
                      <div className="mt-5">
                        <EmptyState
                          title="Add a property first"
                          description="We need your property city and street address before matching local service professionals."
                          actionLabel="Add Property"
                          onAction={() => { setTab('properties'); setShowAddProperty(true); }}
                        />
                      </div>
                    ) : (
                      <form onSubmit={handleCreateBooking} className="mt-6 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Property</label>
                            <select
                              required
                              value={bookPropId}
                              onChange={(e) => {
                                setBookPropId(e.target.value);
                                setBookProviderId('');
                              }}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                            >
                              {data.properties.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label} ({p.serviceAreaName || p.locality}, {p.city})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Service</label>
                            <select
                              required
                              value={bookServiceId}
                              onChange={(e) => {
                                setBookServiceId(e.target.value);
                                setBookProviderId('');
                              }}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                            >
                              {bookingServices.map((s) => {
                                const price = s.cityPrice ?? s.basePrice;
                                const avail = s.isAvailableInCity !== false;
                                return (
                                  <option key={s.id} value={s.id} disabled={!avail}>
                                    {s.name} — {s.pricingType === 'quotation' && price === 0 ? 'On quote' : `${formatINR(price)} ${s.priceUnit}`}
                                    {!avail ? ' (Unavailable in city)' : ''}
                                  </option>
                                );
                              })}
                            </select>
                            {selectedService?.isAvailableInCity === false && (
                              <p className="mt-1 text-xs font-medium text-rose-700">
                                {selectedService.name} is currently unavailable in {selectedBookingProperty?.city || 'this city'}. Please choose an available service.
                              </p>
                            )}
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Preferred Date</label>
                            <input
                              type="date"
                              required
                              value={bookDate}
                              onChange={(e) => setBookDate(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Preferred Time Slot</label>
                            <select
                              value={bookSlot}
                              onChange={(e) => setBookSlot(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                            >
                              <option>09:00 AM – 11:00 AM</option>
                              <option>10:00 AM – 12:00 PM</option>
                              <option>12:00 PM – 02:00 PM</option>
                              <option>02:00 PM – 04:00 PM</option>
                              <option>04:00 PM – 06:00 PM</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Preferred Verified Local Provider (Optional)
                          </label>
                          <select
                            value={bookProviderId}
                            onChange={(e) => setBookProviderId(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                          >
                            <option value="">Auto-match best available local professional</option>
                            {eligibleProviders.map((pr) => (
                              <option key={pr.id} value={pr.id}>
                                {pr.fullName} — {pr.primarySkill} · ★ {pr.ratingAvg || 'New'} · {pr.availabilityStatus}
                              </option>
                            ))}
                          </select>
                          {selectedBookingProperty && eligibleProviders.length === 0 && (
                            <p className="mt-1 text-xs text-slate-500">
                              No provider is directly listed in this area for that service yet; GharBondhu operations will match and confirm an approved local pro for {selectedBookingProperty.city}.
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Instructions / Notes</label>
                          <textarea
                            rows={3}
                            value={bookNotes}
                            onChange={(e) => setBookNotes(e.target.value)}
                            placeholder="Share gate contact details, specific leaks/issues, or key pickup instructions..."
                            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                          />
                        </div>
                        {selectedService && (
                          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
                            <span className="text-slate-600">
                              {selectedService.name} ({selectedService.durationLabel}) ·{' '}
                              <span className="capitalize">{selectedService.pricingType} pricing</span>
                            </span>
                            <span className="font-mono font-bold text-[#0F2342] tabular-nums">
                              {selectedService.pricingType === 'quotation' && effectiveServicePrice === 0
                                ? 'Quotation after site check'
                                : `Estimated ${formatINR(effectiveServicePrice)} ${selectedService.priceUnit}`}
                            </span>
                          </div>
                        )}
                        <button
                          type="submit"
                          disabled={!selectedService || selectedService.isAvailableInCity === false}
                          className="rounded-lg bg-[#EA580C] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
                        >
                          Submit Booking Request
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {tab === 'bookings' && (
                  <div className="space-y-4">
                    {data.bookings.length === 0 ? (
                      <EmptyState
                        title="No bookings found"
                        description="Submit a service request to track local provider assignment and status history."
                        actionLabel="Book a Service"
                        onAction={() => setTab('book')}
                      />
                    ) : (
                      data.bookings.map((b) => (
                        <article key={b.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <p className="font-mono text-xs text-slate-500">
                                {b.bookingCode} · {formatDateShort(b.preferredDate)} · {b.preferredSlot}
                              </p>
                              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2342]">{b.serviceName}</h3>
                              <p className="text-sm text-slate-600">
                                {b.propertyLabel} ({b.serviceAreaName || b.propertyLocality}
                                {b.cityName ? `, ${b.cityName}` : ''})
                                {b.assignedPartnerName ? ` · Provider: ${b.assignedPartnerName}` : ' · Provider pending assignment'}
                              </p>
                            </div>
                            <div className="text-right">
                              <StatusLabel status={b.status} />
                              <p className="mt-1 font-mono text-sm font-bold text-[#0F2342] tabular-nums">
                                {b.pricingType === 'quotation' && b.quotedAmount === 0 ? 'On quote' : formatINR(b.quotedAmount)}
                              </p>
                            </div>
                          </div>

                          {b.completionNotes && (
                            <p className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700">
                              <strong className="text-[#0F2342]">Completion note:</strong> {b.completionNotes}
                            </p>
                          )}

                          {(b.beforePhotoUrl || b.afterPhotoUrl) && (
                            <div className="grid grid-cols-2 gap-3 max-w-md">
                              {b.beforePhotoUrl && (
                                <div className="overflow-hidden rounded-lg border border-slate-200">
                                  <div className="aspect-[4/3]"><SafeImage src={b.beforePhotoUrl} alt="Before work" /></div>
                                  <p className="px-2 py-1 text-[11px] text-slate-500">Before</p>
                                </div>
                              )}
                              {b.afterPhotoUrl && (
                                <div className="overflow-hidden rounded-lg border border-slate-200">
                                  <div className="aspect-[4/3]"><SafeImage src={b.afterPhotoUrl} alt="After work" /></div>
                                  <p className="px-2 py-1 text-[11px] text-slate-500">After</p>
                                </div>
                              )}
                            </div>
                          )}

                          <div className="border-t border-slate-100 pt-3">
                            <p className="text-xs font-semibold text-slate-500 mb-2">Status History</p>
                            <ol className="space-y-1.5 text-xs text-slate-600">
                              {b.history.map((h) => (
                                <li key={h.id} className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-[#0F2342]">{h.toStatus}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{h.changedByName}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-[11px] text-slate-400">{formatDateTimeShort(h.changedAt)}</span>
                                  {h.note && <span className="text-slate-500">— {h.note}</span>}
                                </li>
                              ))}
                            </ol>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            {!['Completed', 'Cancelled', 'Rejected'].includes(b.status) && (
                              <button
                                type="button"
                                onClick={() => handleCancelBooking(b.id)}
                                className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                Cancel Booking
                              </button>
                            )}
                            {b.status === 'Completed' && !b.review && (
                              <button
                                type="button"
                                onClick={() => setReviewBooking(b)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-[#0F2342] hover:bg-slate-50"
                              >
                                <Star className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
                                Rate Service
                              </button>
                            )}
                            {b.review && (
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                                <span>
                                  Your rating: <strong className="text-[#0F2342]">{b.review.rating}/5</strong>
                                  {b.review.comment ? ` — ${b.review.comment}` : ''}
                                </span>
                                {b.review.moderationStatus && (
                                  <StatusLabel
                                    status={
                                      b.review.moderationStatus === 'pending'
                                        ? 'Pending'
                                        : b.review.moderationStatus === 'approved'
                                          ? 'Approved'
                                          : b.review.moderationStatus === 'hidden'
                                            ? 'Hidden'
                                            : 'Rejected'
                                    }
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                )}

                {tab === 'plans' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {catalog.plans.map((plan) => (
                        <div key={plan.id} className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col">
                          <p className="text-xs font-semibold text-[#EA580C]">
                            {formatINR(plan.priceMin)}–{formatINR(plan.priceMax)}/mo range
                          </p>
                          <h3 className="mt-1 font-display text-xl font-bold text-[#0F2342]">{plan.name}</h3>
                          <p className="mt-1 text-sm text-slate-600">{plan.tagline}</p>
                          <p className="mt-4 font-mono text-2xl font-bold text-[#0F2342] tabular-nums">
                            {formatINR(plan.defaultMonthlyPrice)}<span className="font-sans text-xs font-normal text-slate-500"> / month</span>
                          </p>
                          <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-700">
                            {plan.features.map((f) => <li key={f}>• {f}</li>)}
                          </ul>
                          <button
                            type="button"
                            disabled={data.properties.length === 0}
                            onClick={() => {
                              setSubPlanId(plan.id);
                              if (data.properties.length) setSubPropId(String(data.properties[0].id));
                            }}
                            className="mt-6 rounded-lg bg-[#0F2342] py-2.5 text-sm font-semibold text-white hover:bg-[#17325C] disabled:opacity-50"
                          >
                            Subscribe to {plan.name}
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <div className="border-b border-slate-200 px-5 py-3.5">
                        <h3 className="font-display text-sm font-bold text-[#0F2342]">Your Subscriptions</h3>
                      </div>
                      {data.subscriptions.length === 0 ? (
                        <p className="p-5 text-sm text-slate-500">No active subscriptions yet.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-xs text-slate-500">
                              <tr>
                                <th className="px-5 py-3 font-semibold">Plan</th>
                                <th className="px-5 py-3 font-semibold">Property</th>
                                <th className="px-5 py-3 font-semibold">Monthly Fee</th>
                                <th className="px-5 py-3 font-semibold">Next Due</th>
                                <th className="px-5 py-3 font-semibold">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {data.subscriptions.map((s) => (
                                <tr key={s.id}>
                                  <td className="px-5 py-3 font-semibold text-[#0F2342]">{s.planName}</td>
                                  <td className="px-5 py-3 text-slate-600">{s.propertyLabel}</td>
                                  <td className="px-5 py-3 font-mono tabular-nums">{formatINR(s.monthlyFee)}</td>
                                  <td className="px-5 py-3 font-mono text-xs">{formatDateShort(s.nextDueDate)}</td>
                                  <td className="px-5 py-3"><StatusLabel status={s.status} /></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {tab === 'inspections' && (
                  <div className="space-y-5">
                    {data.inspections.length === 0 ? (
                      <EmptyState
                        title="No inspection reports yet"
                        description="Once a GharBondhu inspector completes a site visit, your photo-documented report will appear here."
                      />
                    ) : (
                      data.inspections.map((r) => <InspectionReportCard key={r.id} report={r} />)
                    )}
                  </div>
                )}

                {tab === 'invoices' && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                      <div>
                        <p className="font-semibold text-[#0F2342]">Manual UPI / Cash Payment Verification</p>
                        <p className="text-xs text-slate-600">
                          Pay via UPI to <code className="font-mono font-semibold text-[#0F2342]">{catalog.upiId}</code> ({catalog.upiMerchantName}) and submit your UTR reference below.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => { navigator.clipboard?.writeText(catalog.upiId); showNotice('UPI ID copied.'); }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy UPI ID
                      </button>
                    </div>

                    {data.invoices.length === 0 ? (
                      <EmptyState title="No invoices yet" description="Invoices appear here when you book services or subscribe to a care plan." />
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                              <th className="px-5 py-3 font-semibold">Invoice</th>
                              <th className="px-5 py-3 font-semibold">Description</th>
                              <th className="px-5 py-3 font-semibold">Amount</th>
                              <th className="px-5 py-3 font-semibold">Status</th>
                              <th className="px-5 py-3 font-semibold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {data.invoices.map((inv) => (
                              <tr key={inv.id}>
                                <td className="px-5 py-3 font-mono text-xs font-semibold text-[#0F2342]">{inv.invoiceNumber}</td>
                                <td className="px-5 py-3 text-slate-700">{inv.description}</td>
                                <td className="px-5 py-3 font-mono tabular-nums font-semibold">{formatINR(inv.totalAmount)}</td>
                                <td className="px-5 py-3"><StatusLabel status={inv.status} /></td>
                                <td className="px-5 py-3 text-right">
                                  {inv.status === 'Unpaid' && (
                                    <button
                                      type="button"
                                      onClick={() => setPayingInvoice(inv)}
                                      className="rounded-md bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#C2410C]"
                                    >
                                      Submit Payment
                                    </button>
                                  )}
                                  {inv.status === 'Paid' && (
                                    <span className="text-xs text-slate-400">Paid {inv.paidAt ? formatDateShort(inv.paidAt) : ''}</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'support' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <form onSubmit={handleComplaint} className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Raise a Support Request or Complaint</h2>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                        <input
                          required
                          value={compSubject}
                          onChange={(e) => setCompSubject(e.target.value)}
                          placeholder="e.g. Follow-up on inspection report"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Related Booking (Optional)</label>
                        <select
                          value={compBookingId}
                          onChange={(e) => setCompBookingId(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        >
                          <option value="">None</option>
                          {data.bookings.map((b) => (
                            <option key={b.id} value={b.id}>{b.bookingCode} — {b.serviceName}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Details</label>
                        <textarea
                          required
                          rows={4}
                          value={compDesc}
                          onChange={(e) => setCompDesc(e.target.value)}
                          placeholder="Describe your request clearly..."
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <button type="submit" className="rounded-lg bg-[#0F2342] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]">
                          Submit Ticket
                        </button>
                        <WhatsAppLink
                          phone={catalog.whatsappNumber}
                          message={`Hello GharBondhu Support, I am ${user.fullName} and need help with my property.`}
                          label="Message on WhatsApp"
                        />
                      </div>
                    </form>

                    <div className="lg:col-span-6 space-y-3">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Your Tickets</h2>
                      {data.complaints.length === 0 ? (
                        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">No open support tickets.</p>
                      ) : (
                        data.complaints.map((c) => (
                          <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                            <div className="flex items-start justify-between gap-4">
                              <h3 className="text-sm font-bold text-[#0F2342]">{c.subject}</h3>
                              <StatusLabel status={c.status} />
                            </div>
                            <p className="text-xs text-slate-600">{c.description}</p>
                            {c.adminResponse && (
                              <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                                <strong>GharBondhu Response:</strong> {c.adminResponse}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {tab === 'profile' && (
                  <form onSubmit={handleSaveProfile} className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <h2 className="font-display text-lg font-bold text-[#0F2342]">Customer Profile</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                        <input value={profName} onChange={(e) => setProfName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                        <input value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                        <input value={profCity} onChange={(e) => setProfCity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Pincode</label>
                        <input value={profPin} onChange={(e) => setProfPin(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Mailing Address</label>
                      <input value={profAddr} onChange={(e) => setProfAddr(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Local Emergency Contact</label>
                      <input value={profEmergency} onChange={(e) => setProfEmergency(e.target.value)} placeholder="Relative or caretaker name & phone" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <button type="submit" className="rounded-lg bg-[#0F2342] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]">
                      Save Profile
                    </button>
                  </form>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white min-h-16 pb-[env(safe-area-inset-bottom)] px-1" aria-label="Customer quick navigation">
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
                active ? 'text-[#EA580C]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="truncate max-w-[60px]">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Add Property Modal */}
      <Modal open={showAddProperty} onClose={() => setShowAddProperty(false)} title="Add Property">
        <form onSubmit={handleAddProperty} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Property Name / Label</label>
              <input required value={propLabel} onChange={(e) => setPropLabel(e.target.value)} placeholder="e.g. Boiragimoth Family Home" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Property Type</label>
              <select value={propType} onChange={(e) => setPropType(e.target.value as PropertyRecord['propertyType'])} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="independent_house">Independent House</option>
                <option value="apartment">Apartment / Flat</option>
                <option value="duplex">Duplex</option>
                <option value="commercial">Commercial Space</option>
                <option value="vacant_plot">Vacant Plot</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
              <select
                required
                value={propCityId}
                onChange={(e) => handlePropCityChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {catalog.cities.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.stateName})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Service Area / Locality</label>
              {selectedPropCity && selectedPropCity.areas.length > 0 ? (
                <select
                  value={propServiceAreaId}
                  onChange={(e) => handlePropAreaChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select neighborhood...</option>
                  {selectedPropCity.areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.pincodes.length ? `(${a.pincodes[0]})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  value={propLocality}
                  onChange={(e) => setPropLocality(e.target.value)}
                  placeholder="Locality name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Area (sq ft)</label>
              <input type="number" required min={100} value={propArea} onChange={(e) => setPropArea(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bedrooms</label>
              <input type="number" required min={0} value={propBeds} onChange={(e) => setPropBeds(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Occupancy Status</label>
              <select value={propOcc} onChange={(e) => setPropOcc(e.target.value as PropertyRecord['occupancyStatus'])} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="vacant">Vacant</option>
                <option value="rented">Rented</option>
                <option value="occupied_self">Self Occupied</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pincode</label>
              <input required pattern="\d{6}" value={propPin} onChange={(e) => setPropPin(e.target.value)} placeholder="6-digit PIN" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Street Address</label>
            <input required value={propAddr} onChange={(e) => setPropAddr(e.target.value)} placeholder="House no, road, landmark" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Access / Key Notes</label>
            <textarea rows={2} value={propNotes} onChange={(e) => setPropNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <Upload className="h-3.5 w-3.5" />
              {uploadingPhoto ? 'Uploading...' : 'Upload Property Photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePropPhoto} className="hidden" />
            </label>
            {propPhoto && <span className="text-xs text-emerald-700 font-medium">Photo attached</span>}
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
            Save Property
          </button>
        </form>
      </Modal>

      {/* Payment Modal */}
      <Modal open={Boolean(payingInvoice)} onClose={() => setPayingInvoice(null)} title={`Pay ${payingInvoice?.invoiceNumber || ''}`}>
        {payingInvoice && (
          <form onSubmit={handleSubmitPayment} className="space-y-4">
            <p className="text-sm text-slate-600">
              Amount due: <strong className="font-mono text-[#0F2342]">{formatINR(payingInvoice.totalAmount)}</strong>
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              UPI ID: <code className="font-mono font-semibold text-[#0F2342]">{catalog.upiId}</code> · {catalog.upiMerchantName}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="upi_manual">UPI Transfer (Manual Verification)</option>
                <option value="cash">Cash Paid to Partner / Office</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {payMethod === 'upi_manual' ? 'UPI UTR / Transaction Reference' : 'Receipt / Handover Note'}
              </label>
              <input required value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. 435012345678" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Optional Note</label>
              <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
              Submit for Verification
            </button>
          </form>
        )}
      </Modal>

      {/* Subscription Modal */}
      <Modal open={Boolean(subPlanId)} onClose={() => setSubPlanId(null)} title="Start Monthly Care Plan">
        <form onSubmit={handleSubscribe} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Select Property</label>
            <select value={subPropId} onChange={(e) => setSubPropId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {data?.properties.map((p) => (
                <option key={p.id} value={p.id}>{p.label} ({p.city})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
            <select value={subMethod} onChange={(e) => setSubMethod(e.target.value as PaymentMethod)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="upi_manual">UPI (Verify Manually)</option>
              <option value="cash">Cash Collection</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">UPI UTR Reference (Optional now)</label>
            <input value={subRef} onChange={(e) => setSubRef(e.target.value)} placeholder="Pay later from Invoices or enter UTR now" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#0F2342] py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]">
            Request Plan Activation
          </button>
        </form>
      </Modal>

      {/* Review Modal */}
      <Modal open={Boolean(reviewBooking)} onClose={() => setReviewBooking(null)} title="Rate Your Service">
        <form onSubmit={handleSubmitReview} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Rating</label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setReviewRating(n)}
                  className={`rounded-lg border px-3.5 py-2 text-sm font-bold ${
                    reviewRating >= n ? 'border-[#EA580C] bg-orange-50 text-[#EA580C]' : 'border-slate-200 text-slate-400'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Feedback</label>
            <textarea rows={3} value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
            Submit Review
          </button>
        </form>
      </Modal>
    </div>
  );
};
