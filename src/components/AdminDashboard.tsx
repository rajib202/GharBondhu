import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  ClipboardCheck,
  FileText,
  Globe,
  HelpCircle,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  MapPin,
  Percent,
  Plus,
  Receipt,
  Repeat,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react';
import {
  BOOKING_STATUS_FLOW,
  MARKETPLACE_CATEGORIES,
  type AdminActivityLogRecord,
  type AdminOverviewStats,
  type BookingRecord,
  type BookingStatus,
  type CatalogResponse,
  type CityAdminRecord,
  type CityRecord,
  type CityRevenueSummary,
  type CityServicePricingRecord,
  type CommissionRuleRecord,
  type CommissionScope,
  type ComplaintRecord,
  type ComplaintStatus,
  type InspectionReportRecord,
  type InvoiceRecord,
  type PartnerApprovalStatus,
  type PartnerCommissionRecord,
  type PayoutMethod,
  type PricingType,
  type PropertyRecord,
  type ProviderEarningRecord,
  type ProviderPayoutRecord,
  type ProviderSuggestion,
  type SafeUser,
  type ServiceAreaRequestRecord,
  type ServiceAreaRequestStatus,
  type ServiceRecord,
  type SubscriptionPlanRecord,
  type SubscriptionRecord,
  type SubscriptionStatus,
} from '../shared/types.ts';
import { apiFetch, formatDateShort, formatDateTimeShort, formatINR } from '../lib/api.ts';
import { PWAInstallButton } from '../lib/pwa.tsx';
import { CreateInspectionForm, InspectionReportCard } from './InspectionReportView.tsx';
import { BrandMark, DemoModeNotice, EmptyState, Modal, StatusLabel } from './ui/Primitives.tsx';

type AdminTab =
  | 'overview'
  | 'cities'
  | 'city_admins'
  | 'bookings'
  | 'partners'
  | 'customers'
  | 'properties'
  | 'services'
  | 'city_pricing'
  | 'subscriptions'
  | 'inspections'
  | 'invoices'
  | 'commissions'
  | 'payouts'
  | 'area_requests'
  | 'complaints'
  | 'logs';

interface AdminOverviewPayload {
  isSuperAdmin: boolean;
  scopedCityId: number | null;
  scopedCityName: string | null;
  stats: AdminOverviewStats;
  cities: CityRecord[];
  cityAdmins: CityAdminRecord[];
  cityPricing: CityServicePricingRecord[];
  cityRevenue: CityRevenueSummary[];
  commissionRules: CommissionRuleRecord[];
  providerEarnings: ProviderEarningRecord[];
  providerPayouts: ProviderPayoutRecord[];
  areaRequests: ServiceAreaRequestRecord[];
  customers: SafeUser[];
  partners: SafeUser[];
  properties: PropertyRecord[];
  bookings: BookingRecord[];
  services: ServiceRecord[];
  plans: SubscriptionPlanRecord[];
  subscriptions: SubscriptionRecord[];
  inspections: InspectionReportRecord[];
  invoices: InvoiceRecord[];
  commissions: PartnerCommissionRecord[];
  complaints: ComplaintRecord[];
  logs: AdminActivityLogRecord[];
}

export const AdminDashboard: React.FC<{
  user: SafeUser;
  catalog: CatalogResponse;
  onCatalogRefresh: () => void;
  onLogout: () => void;
  onHome: () => void;
}> = ({ user, catalog, onCatalogRefresh, onLogout, onHome }) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Booking filter & assignment
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [assigningBooking, setAssigningBooking] = useState<BookingRecord | null>(null);
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [suggestions, setSuggestions] = useState<ProviderSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Service modal
  const [editingService, setEditingService] = useState<Partial<ServiceRecord> | null>(null);

  // Complaint modal
  const [editingComplaint, setEditingComplaint] = useState<ComplaintRecord | null>(null);
  const [compStatus, setCompStatus] = useState<ComplaintStatus>('Resolved');
  const [compResp, setCompResp] = useState('');

  // Plan editing state
  const [planDrafts, setPlanDrafts] = useState<Record<number, { min: string; max: string; def: string }>>({});

  // Cities & Areas forms
  const [newCityName, setNewCityName] = useState('');
  const [selectedCityForArea, setSelectedCityForArea] = useState<number>(1);
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaPincodes, setNewAreaPincodes] = useState('');

  // City Admin creation form
  const [caName, setCaName] = useState('');
  const [caEmail, setCaEmail] = useState('');
  const [caPhone, setCaPhone] = useState('');
  const [caPassword, setCaPassword] = useState('');
  const [caCityId, setCaCityId] = useState<string>('2');
  const [caApprove, setCaApprove] = useState(true);
  const [caPricing, setCaPricing] = useState(false);
  const [caComplaints, setCaComplaints] = useState(true);

  // City pricing filter
  const [pricingCityId, setPricingCityId] = useState<string>('');
  const [pricingDrafts, setPricingDrafts] = useState<
    Record<string, { isAvailable: boolean; startingPrice: string; pricingType: PricingType }>
  >({});

  // Commission rule form
  const [ruleScope, setRuleScope] = useState<CommissionScope>('category');
  const [ruleCityId, setRuleCityId] = useState('');
  const [ruleCategory, setRuleCategory] = useState<string>(MARKETPLACE_CATEGORIES[0]);
  const [ruleProviderId, setRuleProviderId] = useState('');
  const [rulePercent, setRulePercent] = useState('20');
  const [ruleLabel, setRuleLabel] = useState('');

  // Confirmed manual payout form
  const [payoutProviderId, setPayoutProviderId] = useState('');
  const [selectedEarningIds, setSelectedEarningIds] = useState<number[]>([]);
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('upi');
  const [payoutReference, setPayoutReference] = useState('');
  const [payoutNotes, setPayoutNotes] = useState('');

  // Legacy location fix state
  const [legacyDrafts, setLegacyDrafts] = useState<Record<string, { cityId: string; areaId: string }>>({});

  const isSuperAdmin = user.role === 'admin' && (data?.isSuperAdmin ?? true);
  const scopedCityName = data?.scopedCityName || user.cityAdminProfile?.cityName || null;
  const canManagePricing =
    isSuperAdmin || Boolean(user.cityAdminProfile?.permissions.canManagePricing);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<AdminOverviewPayload>('/api/admin/overview');
      setData(res);
      const drafts: Record<number, { min: string; max: string; def: string }> = {};
      res.plans.forEach((p) => {
        drafts[p.id] = {
          min: String(p.priceMin),
          max: String(p.priceMax),
          def: String(p.defaultMonthlyPrice),
        };
      });
      setPlanDrafts(drafts);

      if (res.cities.length) {
        setSelectedCityForArea((prev) =>
          res.cities.some((c) => c.id === prev) ? prev : res.cities[0].id
        );
        setPricingCityId((prev) =>
          prev && res.cities.some((c) => String(c.id) === prev) ? prev : String(res.cities[0].id)
        );
      }

      const pDrafts: Record<string, { isAvailable: boolean; startingPrice: string; pricingType: PricingType }> = {};
      res.cityPricing.forEach((row) => {
        pDrafts[`${row.cityId}:${row.serviceId}`] = {
          isAvailable: row.isAvailable,
          startingPrice: String(row.startingPrice),
          pricingType: row.pricingType,
        };
      });
      setPricingDrafts(pDrafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const approvedPartners = (data?.partners || []).filter(
    (p) => p.partnerProfile?.approvalStatus === 'approved'
  );

  const openAssignModal = async (booking: BookingRecord) => {
    setAssigningBooking(booking);
    setSelectedPartnerId(booking.assignedPartnerId ? String(booking.assignedPartnerId) : '');
    setSuggestions([]);
    setLoadingSuggestions(true);
    try {
      const res = await apiFetch<{ suggestions: ProviderSuggestion[] }>(
        `/api/admin/bookings/${booking.id}/suggestions`
      );
      setSuggestions(res.suggestions);
      if (!booking.assignedPartnerId && res.suggestions[0]) {
        setSelectedPartnerId(String(res.suggestions[0].providerId));
      }
    } catch {
      setSuggestions([]);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleAssignPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningBooking || !selectedPartnerId) return;
    try {
      await apiFetch(`/api/admin/bookings/${assigningBooking.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ partnerId: Number(selectedPartnerId) }),
      });
      setAssigningBooking(null);
      setSelectedPartnerId('');
      showNotice('Local provider assigned successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed.');
    }
  };

  const handleBookingStatus = async (bookingId: number, status: BookingStatus) => {
    try {
      await apiFetch(`/api/admin/bookings/${bookingId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      showNotice(`Booking moved to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handlePartnerApproval = async (
    partnerId: number,
    status: PartnerApprovalStatus,
    commissionRate?: number
  ) => {
    try {
      await apiFetch(`/api/admin/partners/${partnerId}/approval`, {
        method: 'POST',
        body: JSON.stringify({ status, commissionRate }),
      });
      showNotice(`Provider updated to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update provider.');
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService) return;
    try {
      await apiFetch('/api/admin/services', {
        method: 'POST',
        body: JSON.stringify({
          id: editingService.id || null,
          name: editingService.name,
          category: editingService.category || MARKETPLACE_CATEGORIES[0],
          summary: editingService.summary,
          description: editingService.description || editingService.summary,
          basePrice: Number(editingService.basePrice),
          priceUnit: editingService.priceUnit || 'starting',
          pricingType: editingService.pricingType || 'fixed',
          durationLabel: editingService.durationLabel || '2 hrs',
          isActive: editingService.isActive ?? true,
          sortOrder: Number(editingService.sortOrder ?? 10),
          imageUrl: editingService.imageUrl || null,
        }),
      });
      setEditingService(null);
      showNotice('Service saved.');
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save service.');
    }
  };

  const handleAddCity = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/cities', {
        method: 'POST',
        body: JSON.stringify({
          name: newCityName.trim(),
          isActive: true,
          launchOrder: (data?.cities.length || 0) + 1,
        }),
      });
      setNewCityName('');
      showNotice('City added and activated.');
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add city.');
    }
  };

  const handleToggleCity = async (city: CityRecord) => {
    try {
      await apiFetch('/api/admin/cities', {
        method: 'POST',
        body: JSON.stringify({
          id: city.id,
          stateId: city.stateId,
          name: city.name,
          isActive: !city.isActive,
          launchOrder: city.launchOrder,
        }),
      });
      showNotice(`${city.name} ${city.isActive ? 'paused' : 'activated'}.`);
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update city.');
    }
  };

  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const pincodes = newAreaPincodes
        .split(',')
        .map((p) => p.trim())
        .filter((p) => /^\d{6}$/.test(p));
      await apiFetch(`/api/admin/cities/${selectedCityForArea}/areas`, {
        method: 'POST',
        body: JSON.stringify({ name: newAreaName.trim(), pincodes, isActive: true }),
      });
      setNewAreaName('');
      setNewAreaPincodes('');
      showNotice('Service area added.');
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add area.');
    }
  };

  const handleCreateCityAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/city-admins', {
        method: 'POST',
        body: JSON.stringify({
          fullName: caName,
          email: caEmail,
          phone: caPhone,
          password: caPassword,
          cityId: Number(caCityId),
          permissions: {
            canApproveProviders: caApprove,
            canManagePricing: caPricing,
            canManageComplaints: caComplaints,
          },
        }),
      });
      setCaName('');
      setCaEmail('');
      setCaPhone('');
      setCaPassword('');
      showNotice('City Admin created and scoped to city.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create City Admin.');
    }
  };

  const handleToggleCityAdmin = async (ca: CityAdminRecord) => {
    try {
      await apiFetch(`/api/admin/city-admins/${ca.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !ca.isActive }),
      });
      showNotice(`City Admin ${ca.isActive ? 'deactivated' : 'activated'}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update City Admin.');
    }
  };

  const handleDeleteCityAdmin = async (id: number) => {
    try {
      await apiFetch(`/api/admin/city-admins/${id}`, { method: 'DELETE' });
      showNotice('City Admin removed.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete City Admin.');
    }
  };

  const handleSaveCityPricing = async (cityId: number, serviceId: number) => {
    const draft = pricingDrafts[`${cityId}:${serviceId}`];
    if (!draft) return;
    try {
      await apiFetch('/api/admin/city-pricing', {
        method: 'PUT',
        body: JSON.stringify({
          cityId,
          serviceId,
          isAvailable: draft.isAvailable,
          startingPrice: Number(draft.startingPrice),
          pricingType: draft.pricingType,
        }),
      });
      showNotice('City pricing updated.');
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update city pricing.');
    }
  };

  const handleAddCommissionRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/commission-rules', {
        method: 'POST',
        body: JSON.stringify({
          scope: ruleScope,
          cityId: ruleScope === 'city' || (ruleScope === 'category' && ruleCityId) ? Number(ruleCityId) || null : null,
          category: ruleScope === 'category' ? ruleCategory : null,
          providerId: ruleScope === 'provider' ? Number(ruleProviderId) || null : null,
          platformPercent: Number(rulePercent),
          label: ruleLabel.trim() || `${ruleScope} rule (${100 - Number(rulePercent)}%/${rulePercent}%)`,
          isActive: true,
        }),
      });
      setRuleLabel('');
      showNotice('Commission rule saved.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save commission rule.');
    }
  };

  const handleDeleteCommissionRule = async (id: number) => {
    try {
      await apiFetch(`/api/admin/commission-rules/${id}`, { method: 'DELETE' });
      showNotice('Commission rule removed.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete rule.');
    }
  };

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutProviderId || selectedEarningIds.length === 0) {
      setError('Select a provider and at least one pending earning.');
      return;
    }
    try {
      await apiFetch('/api/admin/payouts', {
        method: 'POST',
        body: JSON.stringify({
          providerId: Number(payoutProviderId),
          earningIds: selectedEarningIds,
          paymentMethod: payoutMethod,
          paymentReference: payoutReference.trim(),
          notes: payoutNotes.trim(),
        }),
      });
      setSelectedEarningIds([]);
      setPayoutReference('');
      setPayoutNotes('');
      showNotice('Confirmed payout recorded and earnings marked Settled.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record payout.');
    }
  };

  const handleAreaRequestStatus = async (id: number, status: ServiceAreaRequestStatus) => {
    try {
      await apiFetch(`/api/admin/area-requests/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      showNotice(`Area request marked ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update request.');
    }
  };

  const handleAssignLegacyLocation = async (entityType: 'property' | 'booking' | 'partner', entityId: number) => {
    const draft = legacyDrafts[`${entityType}:${entityId}`];
    if (!draft?.cityId) return;
    try {
      await apiFetch('/api/admin/legacy-location', {
        method: 'POST',
        body: JSON.stringify({
          entityType,
          entityId,
          cityId: Number(draft.cityId),
          serviceAreaId: draft.areaId ? Number(draft.areaId) : null,
        }),
      });
      showNotice(`Mapped legacy ${entityType} #${entityId}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not map legacy location.');
    }
  };

  const handleSavePlanPrice = async (planId: number) => {
    const draft = planDrafts[planId];
    if (!draft) return;
    try {
      await apiFetch(`/api/admin/plans/${planId}`, {
        method: 'PUT',
        body: JSON.stringify({
          priceMin: Number(draft.min),
          priceMax: Number(draft.max),
          defaultMonthlyPrice: Number(draft.def),
        }),
      });
      showNotice('Subscription pricing updated.');
      await loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update plan.');
    }
  };

  const handleSubStatus = async (subId: number, status: SubscriptionStatus) => {
    try {
      await apiFetch(`/api/admin/subscriptions/${subId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      showNotice(`Subscription set to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.');
    }
  };

  const handleVerifyPayment = async (invoiceId: number, paymentId: number, approve: boolean) => {
    try {
      await apiFetch(`/api/admin/invoices/${invoiceId}/payments/${paymentId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ approve, notes: approve ? 'Verified by admin' : 'Reference mismatch' }),
      });
      showNotice(approve ? 'Payment verified and invoice marked Paid.' : 'Payment rejected.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleResolveComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingComplaint) return;
    try {
      await apiFetch(`/api/admin/complaints/${editingComplaint.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: compStatus, adminResponse: compResp }),
      });
      setEditingComplaint(null);
      setCompResp('');
      showNotice('Complaint updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.');
    }
  };

  const navItems = useMemo(() => {
    const items: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
      { id: 'overview', label: 'Overview & Revenue', icon: LayoutDashboard },
      ...(isSuperAdmin
        ? [
            { id: 'cities' as const, label: 'Cities & Areas', icon: Globe },
            { id: 'city_admins' as const, label: 'City Admins', icon: UserCog },
          ]
        : []),
      { id: 'bookings', label: 'Bookings', icon: FileText },
      { id: 'partners', label: 'Local Providers', icon: ShieldCheck },
      { id: 'customers', label: 'Customers', icon: Users },
      { id: 'properties', label: 'Properties', icon: Building2 },
      ...(isSuperAdmin ? [{ id: 'services' as const, label: 'Services & Plans', icon: Wrench }] : []),
      ...(canManagePricing ? [{ id: 'city_pricing' as const, label: 'City Pricing', icon: MapPin }] : []),
      { id: 'subscriptions', label: 'Subscriptions', icon: Repeat },
      { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
      { id: 'invoices', label: 'Invoices & Payments', icon: Receipt },
      ...(isSuperAdmin ? [{ id: 'commissions' as const, label: 'Commission Rules', icon: Percent }] : []),
      { id: 'payouts', label: 'Earnings & Payouts', icon: IndianRupee },
      { id: 'area_requests', label: 'Area Requests', icon: MapPin },
      { id: 'complaints', label: 'Complaints', icon: HelpCircle },
      { id: 'logs', label: 'Activity Logs', icon: Activity },
    ];
    return items;
  }, [isSuperAdmin, canManagePricing]);

  const filteredBookings = (data?.bookings || []).filter(
    (b) => statusFilter === 'All' || b.status === statusFilter
  );

  const pendingEarningsForSelectedProvider = useMemo(() => {
    const pId = Number(payoutProviderId);
    if (!pId) return [];
    return (data?.providerEarnings || []).filter((e) => e.providerId === pId && e.paymentStatus === 'Pending');
  }, [data?.providerEarnings, payoutProviderId]);

  const legacyProperties = (data?.properties || []).filter((p) => p.needsLocationReview || !p.cityId);
  const legacyBookings = (data?.bookings || []).filter((b) => b.needsLocationReview || !b.cityId);
  const legacyPartners = (data?.partners || []).filter((p) => p.partnerProfile?.needsLocationReview || !p.partnerProfile?.cityId);

  const cityPricingRows = (data?.cityPricing || []).filter(
    (row) => !pricingCityId || String(row.cityId) === pricingCityId
  );

  const selectedCityObjForAreas = data?.cities.find((c) => c.id === selectedCityForArea) || null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <DemoModeNotice dataMode={catalog.dataMode} />
      <div className="flex flex-1">
        <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0F2342] text-white sticky top-0 h-screen">
          <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
            <button type="button" onClick={onHome}><BrandMark tone="light" /></button>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    tab === item.id ? 'bg-[#EA580C] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-white/10 space-y-3 text-xs">
            <div>
              <p className="font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-slate-400">
                {isSuperAdmin ? 'Super Admin (All Cities)' : `City Admin · ${scopedCityName || 'Scoped'}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 py-2 font-semibold hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 sm:px-6 h-16">
            <div className="flex items-center gap-3 min-w-0">
              <button type="button" onClick={onHome} className="lg:hidden shrink-0"><BrandMark /></button>
              <h1 className="font-display text-base sm:text-lg font-bold text-[#0F2342] truncate">
                {isSuperAdmin ? 'Super Admin' : `City Admin — ${scopedCityName || ''}`} / {navItems.find((i) => i.id === tab)?.label}
              </h1>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton variant="light" />
              <select
                value={tab}
                onChange={(e) => setTab(e.target.value as AdminTab)}
                className="lg:hidden rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-medium text-[#0F2342]"
                aria-label="Admin section"
              >
                {navItems.map((i) => (
                  <option key={i.id} value={i.id}>{i.label}</option>
                ))}
              </select>
              <button type="button" onClick={onLogout} className="lg:hidden rounded-lg border border-slate-300 p-2" aria-label="Sign out">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl p-4 sm:p-6 space-y-6">
            {!isSuperAdmin && scopedCityName && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
                You are operating strictly within <strong>{scopedCityName}</strong>. Access to other cities, master catalog, commission rules, and global payouts is restricted by server-side RBAC.
              </div>
            )}

            {toast && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{toast}</div>}
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex justify-between gap-4">
                <span>{error}</span>
                <button type="button" onClick={() => setError('')} className="underline text-xs shrink-0">Dismiss</button>
              </div>
            )}

            {loading || !data ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => <div key={i} className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />)}
              </div>
            ) : (
              <>
                {tab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      {[
                        { label: 'Active Cities', value: data.stats.activeCities },
                        { label: 'Total Customers', value: data.stats.totalCustomers },
                        { label: 'Local Providers', value: data.stats.totalProviders },
                        { label: 'Total Bookings', value: data.stats.totalBookings },
                        { label: 'Pending Bookings', value: data.stats.pendingBookings, accent: true },
                        { label: 'Active Subscriptions', value: data.stats.activeSubscriptions },
                        { label: 'Gross Revenue', value: formatINR(data.stats.monthlyRevenue), mono: true },
                        { label: 'Platform Commission', value: formatINR(data.stats.totalPlatformCommission), mono: true, accent: true },
                      ].map((kpi) => (
                        <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-5">
                          <p className="text-xs text-slate-500">{kpi.label}</p>
                          <p
                            className={`mt-1.5 text-2xl font-bold tabular-nums ${
                              kpi.mono ? 'font-mono' : 'font-display'
                            } ${kpi.accent ? 'text-[#EA580C]' : 'text-[#0F2342]'}`}
                          >
                            {kpi.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <button type="button" onClick={() => setTab('partners')} className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-[#EA580C]">
                        <p className="text-xs text-slate-500">Provider Approvals</p>
                        <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">{data.stats.pendingPartnerApprovals}</p>
                      </button>
                      <button type="button" onClick={() => setTab('invoices')} className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-[#EA580C]">
                        <p className="text-xs text-slate-500">Payments to Verify</p>
                        <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">{data.stats.pendingPayments}</p>
                      </button>
                      <button type="button" onClick={() => setTab('area_requests')} className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-[#EA580C]">
                        <p className="text-xs text-slate-500">Open Area Requests</p>
                        <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">{data.stats.openAreaRequests}</p>
                      </button>
                      <button type="button" onClick={() => setTab('complaints')} className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-[#EA580C]">
                        <p className="text-xs text-slate-500">Open Complaints</p>
                        <p className="mt-1 font-display text-xl font-bold text-[#0F2342] tabular-nums">{data.stats.openComplaints}</p>
                      </button>
                    </div>

                    {/* City-wise Revenue Summary */}
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-slate-200">
                        <h2 className="font-display text-base font-bold text-[#0F2342]">City-Wise Marketplace Performance</h2>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                              <th className="px-5 py-3 font-semibold">City</th>
                              <th className="px-5 py-3 font-semibold">Bookings</th>
                              <th className="px-5 py-3 font-semibold">Completed</th>
                              <th className="px-5 py-3 font-semibold">Active Pros</th>
                              <th className="px-5 py-3 font-semibold">Gross Revenue</th>
                              <th className="px-5 py-3 font-semibold">Platform Comm.</th>
                              <th className="px-5 py-3 font-semibold">Provider Share</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {data.cityRevenue.map((row) => (
                              <tr key={row.cityId}>
                                <td className="px-5 py-3 font-semibold text-[#0F2342]">{row.cityName}</td>
                                <td className="px-5 py-3 font-mono tabular-nums">{row.bookingsCount}</td>
                                <td className="px-5 py-3 font-mono tabular-nums">{row.completedBookings}</td>
                                <td className="px-5 py-3 font-mono tabular-nums">{row.activeProviders}</td>
                                <td className="px-5 py-3 font-mono tabular-nums">{formatINR(row.grossRevenue)}</td>
                                <td className="px-5 py-3 font-mono tabular-nums text-[#EA580C]">{formatINR(row.platformCommission)}</td>
                                <td className="px-5 py-3 font-mono tabular-nums text-emerald-700">{formatINR(row.providerEarnings)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {tab === 'cities' && isSuperAdmin && (
                  <div className="space-y-6">
                    <form onSubmit={handleAddCity} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[220px]">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Add New Launch City (Assam)</label>
                        <input
                          required
                          value={newCityName}
                          onChange={(e) => setNewCityName(e.target.value)}
                          placeholder="e.g. Silchar, Bongaigaon, Lakhimpur"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[#EA580C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#C2410C]">
                        <Plus className="h-4 w-4" />
                        Add City
                      </button>
                    </form>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                        {data.cities.map((c) => (
                          <div
                            key={c.id}
                            className={`p-4 flex items-center justify-between gap-3 cursor-pointer ${
                              selectedCityForArea === c.id ? 'bg-orange-50/50' : 'hover:bg-slate-50'
                            }`}
                            onClick={() => setSelectedCityForArea(c.id)}
                          >
                            <div>
                              <p className="font-semibold text-[#0F2342]">{c.name}</p>
                              <p className="text-xs text-slate-500">
                                {c.areas.length} service areas · {c.activeProvidersCount ?? 0} pros
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleCity(c);
                              }}
                              className={`rounded-md px-2.5 py-1 text-xs font-semibold border ${
                                c.isActive
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-300 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {c.isActive ? 'Active' : 'Paused'}
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                        <h3 className="font-display text-base font-bold text-[#0F2342]">
                          Service Areas &amp; Pincodes — {selectedCityObjForAreas?.name || ''}
                        </h3>
                        <form onSubmit={handleAddArea} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <input
                            required
                            value={newAreaName}
                            onChange={(e) => setNewAreaName(e.target.value)}
                            placeholder="Area / Neighborhood name"
                            className="sm:col-span-5 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                          <input
                            value={newAreaPincodes}
                            onChange={(e) => setNewAreaPincodes(e.target.value)}
                            placeholder="Pincodes (comma-separated)"
                            className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                          />
                          <button type="submit" className="sm:col-span-3 rounded-lg bg-[#0F2342] px-3 py-2 text-xs font-semibold text-white hover:bg-[#17325C]">
                            Add Area
                          </button>
                        </form>
                        <div className="divide-y divide-slate-100">
                          {(selectedCityObjForAreas?.areas || []).map((a) => (
                            <div key={a.id} className="py-2.5 flex items-center justify-between text-sm">
                              <span className="font-medium text-[#0F2342]">{a.name}</span>
                              <span className="font-mono text-xs text-slate-500">PIN: {a.pincodes.join(', ') || '—'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {tab === 'city_admins' && isSuperAdmin && (
                  <div className="space-y-6">
                    <form onSubmit={handleCreateCityAdmin} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <h2 className="font-display text-base font-bold text-[#0F2342]">Create City Admin</h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <input required value={caName} onChange={(e) => setCaName(e.target.value)} placeholder="Full name" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        <input required type="email" value={caEmail} onChange={(e) => setCaEmail(e.target.value)} placeholder="Email address" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        <input required value={caPhone} onChange={(e) => setCaPhone(e.target.value)} placeholder="Phone number" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        <input required type="password" minLength={8} value={caPassword} onChange={(e) => setCaPassword(e.target.value)} placeholder="Password (min 8 chars)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        <select value={caCityId} onChange={(e) => setCaCityId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                          {data.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={caApprove} onChange={(e) => setCaApprove(e.target.checked)} /> Approve city providers</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={caPricing} onChange={(e) => setCaPricing(e.target.checked)} /> Edit city pricing</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={caComplaints} onChange={(e) => setCaComplaints(e.target.checked)} /> Handle city complaints</label>
                      </div>
                      <button type="submit" className="rounded-lg bg-[#EA580C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#C2410C]">
                        Create City Admin
                      </button>
                    </form>

                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Admin</th>
                            <th className="px-5 py-3 font-semibold">City Scope</th>
                            <th className="px-5 py-3 font-semibold">Permissions</th>
                            <th className="px-5 py-3 font-semibold">Status</th>
                            <th className="px-5 py-3 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.cityAdmins.map((ca) => (
                            <tr key={ca.id}>
                              <td className="px-5 py-3">
                                <div className="font-semibold text-[#0F2342]">{ca.fullName}</div>
                                <div className="text-xs text-slate-500">{ca.email} · {ca.phone}</div>
                              </td>
                              <td className="px-5 py-3 font-medium text-[#0F2342]">{ca.cityName}</td>
                              <td className="px-5 py-3 text-xs text-slate-600">
                                {[
                                  ca.permissions.canApproveProviders && 'Providers',
                                  ca.permissions.canManagePricing && 'Pricing',
                                  ca.permissions.canManageComplaints && 'Complaints',
                                ].filter(Boolean).join(', ') || 'View/Assign'}
                              </td>
                              <td className="px-5 py-3"><StatusLabel status={ca.isActive ? 'Active' : 'Void'} /></td>
                              <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleToggleCityAdmin(ca)}
                                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-50"
                                >
                                  {ca.isActive ? 'Pause' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCityAdmin(ca.id)}
                                  className="rounded border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                                  aria-label="Remove City Admin"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'bookings' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-200/70 p-1 w-fit">
                      {['All', ...BOOKING_STATUS_FLOW].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusFilter(st)}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                            statusFilter === st ? 'bg-white text-[#0F2342] shadow-sm' : 'text-slate-600 hover:text-[#0F2342]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>

                    {filteredBookings.length === 0 ? (
                      <EmptyState title="No bookings match this filter" description="Switch status tabs to inspect other requests." />
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                              <th className="px-4 py-3 font-semibold">Code</th>
                              <th className="px-4 py-3 font-semibold">Customer &amp; City</th>
                              <th className="px-4 py-3 font-semibold">Service</th>
                              <th className="px-4 py-3 font-semibold">Provider</th>
                              <th className="px-4 py-3 font-semibold">Status</th>
                              <th className="px-4 py-3 font-semibold text-right">Manage</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredBookings.map((b) => (
                              <tr key={b.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F2342]">
                                  {b.bookingCode}
                                  <div className="text-[11px] font-normal text-slate-400">{formatDateShort(b.preferredDate)}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-[#0F2342]">{b.customerName}</div>
                                  <div className="text-xs text-slate-500">
                                    {b.propertyLabel} · {b.serviceAreaName || b.propertyLocality}
                                    {b.cityName ? `, ${b.cityName}` : ''}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div>{b.serviceName}</div>
                                  <div className="font-mono text-xs text-slate-500">
                                    {b.pricingType === 'quotation' && b.quotedAmount === 0 ? 'On quote' : formatINR(b.quotedAmount)}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-700">{b.assignedPartnerName || 'Unassigned'}</td>
                                <td className="px-4 py-3"><StatusLabel status={b.status} /></td>
                                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => openAssignModal(b)}
                                    className="rounded-md bg-[#0F2342] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#17325C]"
                                  >
                                    Assign
                                  </button>
                                  <select
                                    value={b.status}
                                    onChange={(e) => handleBookingStatus(b.id, e.target.value as BookingStatus)}
                                    className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                                    aria-label="Update booking status"
                                  >
                                    {BOOKING_STATUS_FLOW.map((s) => (
                                      <option key={s} value={s}>{s}</option>
                                    ))}
                                  </select>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'partners' && (
                  <div className="space-y-4">
                    {data.partners.map((p) => (
                      <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h3 className="font-display text-base font-bold text-[#0F2342]">{p.fullName}</h3>
                            <StatusLabel status={p.partnerProfile?.approvalStatus || 'pending'} />
                            <StatusLabel status={p.partnerProfile?.availabilityStatus || 'available'} />
                            {p.partnerProfile?.needsLocationReview && (
                              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Needs Location Review</span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">
                            <strong>{p.partnerProfile?.cityName || 'Unassigned city'}</strong> · {p.partnerProfile?.primarySkill} · {p.partnerProfile?.experienceYears} yrs
                            {p.partnerProfile?.ratingAvg ? ` · ★ ${p.partnerProfile.ratingAvg.toFixed(1)}` : ''}
                          </p>
                          <p className="text-xs text-slate-500">
                            Areas: {p.partnerProfile?.serviceAreas?.map((a) => `${a.serviceAreaName} (${a.approvalStatus})`).join(', ') || p.partnerProfile?.serviceArea || '—'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {p.email} · {p.phone} · ID: {p.partnerProfile?.idProofType} (••••{p.partnerProfile?.idProofLast4}) ·{' '}
                            {p.partnerProfile?.effectiveCommission
                              ? `Effective Split: ${p.partnerProfile.effectiveCommission.providerPercent}% provider / ${p.partnerProfile.effectiveCommission.platformPercent}% platform (${p.partnerProfile.effectiveCommission.description})`
                              : 'Effective Split: governed by active Commission Rules'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handlePartnerApproval(p.id, 'approved')}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePartnerApproval(p.id, 'rejected')}
                            className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePartnerApproval(p.id, 'suspended')}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Suspend
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {tab === 'customers' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Name</th>
                          <th className="px-5 py-3 font-semibold">Contact</th>
                          <th className="px-5 py-3 font-semibold">Location</th>
                          <th className="px-5 py-3 font-semibold">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.customers.map((c) => (
                          <tr key={c.id}>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{c.fullName}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">{c.email}<br />{c.phone}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              {c.customerProfile?.city || '—'}
                              {c.customerProfile?.isNriOrOutstation ? ' · Outstation/NRI' : ''}
                            </td>
                            <td className="px-5 py-3 font-mono text-xs text-slate-500">{formatDateShort(c.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === 'properties' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Property</th>
                          <th className="px-5 py-3 font-semibold">Owner</th>
                          <th className="px-5 py-3 font-semibold">Type &amp; Size</th>
                          <th className="px-5 py-3 font-semibold">City &amp; Address</th>
                          <th className="px-5 py-3 font-semibold">Occupancy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.properties.map((p) => (
                          <tr key={p.id}>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{p.label}</td>
                            <td className="px-5 py-3 text-slate-700">{p.customerName}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">{p.propertyType.replace('_', ' ')} · {p.areaSqft} sq ft</td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              <strong>{p.city}</strong> · {p.addressLine}, {p.serviceAreaName || p.locality} ({p.pincode})
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-700">{p.occupancyStatus.replace('_', ' ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === 'services' && isSuperAdmin && (
                  <div className="space-y-6">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingService({
                            name: '',
                            category: MARKETPLACE_CATEGORIES[0],
                            summary: '',
                            description: '',
                            basePrice: 599,
                            priceUnit: 'starting',
                            pricingType: 'fixed',
                            durationLabel: '2 hrs',
                            isActive: true,
                            sortOrder: data.services.length + 1,
                          })
                        }
                        className="inline-flex items-center gap-2 rounded-lg bg-[#EA580C] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#C2410C]"
                      >
                        <Plus className="h-4 w-4" />
                        Add Service
                      </button>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Service</th>
                            <th className="px-5 py-3 font-semibold">Category</th>
                            <th className="px-5 py-3 font-semibold">Base Price</th>
                            <th className="px-5 py-3 font-semibold">Type</th>
                            <th className="px-5 py-3 font-semibold">Status</th>
                            <th className="px-5 py-3 font-semibold text-right">Edit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.services.map((s) => (
                            <tr key={s.id}>
                              <td className="px-5 py-3 font-semibold text-[#0F2342]">{s.name}</td>
                              <td className="px-5 py-3 text-xs text-slate-600">{s.category}</td>
                              <td className="px-5 py-3 font-mono tabular-nums">
                                {formatINR(s.basePrice)} <span className="font-sans text-xs text-slate-400">{s.priceUnit}</span>
                              </td>
                              <td className="px-5 py-3 text-xs capitalize text-slate-600">{s.pricingType}</td>
                              <td className="px-5 py-3"><StatusLabel status={s.isActive ? 'Active' : 'Void'} /></td>
                              <td className="px-5 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setEditingService(s)}
                                  className="text-xs font-semibold text-[#EA580C] hover:underline"
                                >
                                  Edit
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {data.plans.map((p) => {
                        const draft = planDrafts[p.id] || { min: String(p.priceMin), max: String(p.priceMax), def: String(p.defaultMonthlyPrice) };
                        return (
                          <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                            <h3 className="font-display text-base font-bold text-[#0F2342]">{p.name} Pricing</h3>
                            <div className="grid grid-cols-3 gap-3 text-xs">
                              <div>
                                <label className="block text-slate-500 mb-1">Min (₹)</label>
                                <input type="number" value={draft.min} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.id]: { ...draft, min: e.target.value } }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono" />
                              </div>
                              <div>
                                <label className="block text-slate-500 mb-1">Max (₹)</label>
                                <input type="number" value={draft.max} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.id]: { ...draft, max: e.target.value } }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono" />
                              </div>
                              <div>
                                <label className="block text-slate-500 mb-1">Active Rate (₹)</label>
                                <input type="number" value={draft.def} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.id]: { ...draft, def: e.target.value } }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono" />
                              </div>
                            </div>
                            <button type="button" onClick={() => handleSavePlanPrice(p.id)} className="rounded-lg bg-[#0F2342] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#17325C]">
                              Update Plan Price
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {tab === 'city_pricing' && canManagePricing && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-slate-600">Configure city-specific starting prices, fixed/quotation mode, and availability.</p>
                      <select
                        value={pricingCityId}
                        onChange={(e) => setPricingCityId(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F2342]"
                      >
                        {data.cities.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Service</th>
                            <th className="px-4 py-3 font-semibold">Available</th>
                            <th className="px-4 py-3 font-semibold">Mode</th>
                            <th className="px-4 py-3 font-semibold">Starting Price (₹)</th>
                            <th className="px-4 py-3 font-semibold text-right">Save</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {cityPricingRows.map((row) => {
                            const key = `${row.cityId}:${row.serviceId}`;
                            const draft = pricingDrafts[key] || {
                              isAvailable: row.isAvailable,
                              startingPrice: String(row.startingPrice),
                              pricingType: row.pricingType,
                            };
                            return (
                              <tr key={key}>
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-[#0F2342]">{row.serviceName}</div>
                                  <div className="text-[11px] text-slate-500">{row.category}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <input
                                    type="checkbox"
                                    checked={draft.isAvailable}
                                    onChange={(e) =>
                                      setPricingDrafts((prev) => ({
                                        ...prev,
                                        [key]: { ...draft, isAvailable: e.target.checked },
                                      }))
                                    }
                                    className="h-4 w-4 rounded"
                                  />
                                </td>
                                <td className="px-4 py-3">
                                  <select
                                    value={draft.pricingType}
                                    onChange={(e) =>
                                      setPricingDrafts((prev) => ({
                                        ...prev,
                                        [key]: { ...draft, pricingType: e.target.value as PricingType },
                                      }))
                                    }
                                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                                  >
                                    <option value="fixed">Fixed</option>
                                    <option value="quotation">Quotation</option>
                                  </select>
                                </td>
                                <td className="px-4 py-3">
                                  <input
                                    type="number"
                                    min={0}
                                    value={draft.startingPrice}
                                    onChange={(e) =>
                                      setPricingDrafts((prev) => ({
                                        ...prev,
                                        [key]: { ...draft, startingPrice: e.target.value },
                                      }))
                                    }
                                    className="w-24 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                                  />
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveCityPricing(row.cityId, row.serviceId)}
                                    className="rounded bg-[#0F2342] px-3 py-1 text-xs font-semibold text-white hover:bg-[#17325C]"
                                  >
                                    Save
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'subscriptions' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Customer</th>
                          <th className="px-5 py-3 font-semibold">Plan &amp; Property</th>
                          <th className="px-5 py-3 font-semibold">Fee</th>
                          <th className="px-5 py-3 font-semibold">Status</th>
                          <th className="px-5 py-3 font-semibold text-right">Change</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.subscriptions.map((s) => (
                          <tr key={s.id}>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{s.customerName}</td>
                            <td className="px-5 py-3 text-xs text-slate-600">{s.planName} · {s.propertyLabel}</td>
                            <td className="px-5 py-3 font-mono tabular-nums">{formatINR(s.monthlyFee)}</td>
                            <td className="px-5 py-3"><StatusLabel status={s.status} /></td>
                            <td className="px-5 py-3 text-right">
                              <select
                                value={s.status}
                                onChange={(e) => handleSubStatus(s.id, e.target.value as SubscriptionStatus)}
                                className="rounded border border-slate-300 px-2 py-1 text-xs"
                              >
                                <option value="Pending Payment">Pending Payment</option>
                                <option value="Active">Active</option>
                                <option value="Paused">Paused</option>
                                <option value="Cancelled">Cancelled</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {tab === 'inspections' && (
                  <div className="space-y-6">
                    {data.properties.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-white p-6">
                        <h2 className="font-display text-base font-bold text-[#0F2342] mb-4">Create Inspection Report</h2>
                        <CreateInspectionForm
                          properties={data.properties}
                          onCreated={() => { showNotice('Inspection report published.'); loadData(); }}
                        />
                      </div>
                    )}
                    <div className="space-y-4">
                      {data.inspections.map((r) => <InspectionReportCard key={r.id} report={r} />)}
                    </div>
                  </div>
                )}

                {tab === 'invoices' && (
                  <div className="space-y-4">
                    {data.invoices.map((inv) => (
                      <div key={inv.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <p className="font-mono text-xs text-slate-500">{inv.invoiceNumber} · Due {formatDateShort(inv.dueDate)}</p>
                            <h3 className="font-semibold text-[#0F2342]">{inv.description}</h3>
                            <p className="text-xs text-slate-500">Customer: {inv.customerName}{inv.cityName ? ` · ${inv.cityName}` : ''}</p>
                          </div>
                          <div className="text-right">
                            <StatusLabel status={inv.status} />
                            <p className="font-mono text-base font-bold text-[#0F2342] tabular-nums">{formatINR(inv.totalAmount)}</p>
                          </div>
                        </div>

                        {inv.payments.length > 0 && (
                          <div className="border-t border-slate-100 pt-3 space-y-2">
                            {inv.payments.map((pay) => (
                              <div key={pay.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                                <div>
                                  <span className="font-semibold text-[#0F2342]">
                                    {pay.method === 'upi_manual' ? 'UPI' : 'Cash'} · {formatINR(pay.amount)}
                                  </span>
                                  <span className="mx-2 text-slate-300">|</span>
                                  <span className="font-mono text-slate-700">Ref: {pay.utrOrReference}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <StatusLabel status={pay.verificationStatus} />
                                  {pay.verificationStatus === 'Pending Verification' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleVerifyPayment(inv.id, pay.id, true)}
                                        className="rounded bg-emerald-700 px-2.5 py-1 text-white font-semibold hover:bg-emerald-800"
                                      >
                                        Verify
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleVerifyPayment(inv.id, pay.id, false)}
                                        className="rounded border border-rose-200 px-2.5 py-1 text-rose-700 font-semibold hover:bg-rose-50"
                                      >
                                        Reject
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {tab === 'commissions' && isSuperAdmin && (
                  <div className="space-y-6">
                    <form onSubmit={handleAddCommissionRule} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#0F2342]">Platform Commission Rules</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Precedence order: Provider override &gt; City + Category &gt; Category &gt; City &gt; Active Global rule (fallback 80% provider / 20% platform). All new booking earnings use these rules rather than the legacy partner profile rate; existing completed earnings and payouts remain preserved.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <select value={ruleScope} onChange={(e) => setRuleScope(e.target.value as CommissionScope)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                          <option value="global">Global</option>
                          <option value="city">City</option>
                          <option value="category">Category (opt. City)</option>
                          <option value="provider">Specific Provider</option>
                        </select>
                        {(ruleScope === 'city' || ruleScope === 'category') && (
                          <select value={ruleCityId} onChange={(e) => setRuleCityId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                            <option value="">All cities</option>
                            {data.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        )}
                        {ruleScope === 'category' && (
                          <select value={ruleCategory} onChange={(e) => setRuleCategory(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                            {MARKETPLACE_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                          </select>
                        )}
                        {ruleScope === 'provider' && (
                          <select value={ruleProviderId} onChange={(e) => setRuleProviderId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                            <option value="">Select provider...</option>
                            {data.partners.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
                          </select>
                        )}
                        <input
                          type="number"
                          min={0}
                          max={60}
                          required
                          value={rulePercent}
                          onChange={(e) => setRulePercent(e.target.value)}
                          placeholder="Platform %"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                        />
                        <input
                          value={ruleLabel}
                          onChange={(e) => setRuleLabel(e.target.value)}
                          placeholder="Rule label (optional)"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                        />
                      </div>
                      <button type="submit" className="rounded-lg bg-[#EA580C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#C2410C]">
                        Save Commission Rule
                      </button>
                    </form>

                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Scope</th>
                            <th className="px-5 py-3 font-semibold">Target</th>
                            <th className="px-5 py-3 font-semibold">Split (Platform / Provider)</th>
                            <th className="px-5 py-3 font-semibold">Label</th>
                            <th className="px-5 py-3 font-semibold text-right">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.commissionRules.map((r) => (
                            <tr key={r.id}>
                              <td className="px-5 py-3 font-semibold uppercase text-xs text-[#0F2342]">{r.scope}</td>
                              <td className="px-5 py-3 text-xs text-slate-600">
                                {[r.cityName, r.category, r.providerName].filter(Boolean).join(' · ') || 'All orders'}
                              </td>
                              <td className="px-5 py-3 font-mono font-semibold tabular-nums">
                                <span className="text-[#EA580C]">{r.platformPercent}%</span> / <span className="text-emerald-700">{r.providerPercent}%</span>
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-700">{r.label}</td>
                              <td className="px-5 py-3 text-right">
                                {r.scope !== 'global' && (
                                  <button type="button" onClick={() => handleDeleteCommissionRule(r.id)} className="text-xs font-semibold text-rose-700 hover:underline">
                                    Delete
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'payouts' && (
                  <div className="space-y-6">
                    {isSuperAdmin && (
                      <form onSubmit={handleRecordPayout} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                        <div>
                          <h2 className="font-display text-base font-bold text-[#0F2342]">Record Confirmed Manual Provider Payout</h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            No payout is marked Settled without a verified bank transfer / UPI UTR / receipt reference.
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <select
                            required
                            value={payoutProviderId}
                            onChange={(e) => {
                              setPayoutProviderId(e.target.value);
                              setSelectedEarningIds([]);
                            }}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          >
                            <option value="">Select provider...</option>
                            {data.partners.map((p) => (
                              <option key={p.id} value={p.id}>{p.fullName} ({p.partnerProfile?.cityName || '—'})</option>
                            ))}
                          </select>
                          <select value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value as PayoutMethod)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                            <option value="upi">UPI Transfer</option>
                            <option value="bank_transfer">Bank Transfer (IMPS/NEFT)</option>
                            <option value="cash">Cash Handover</option>
                          </select>
                          <input
                            required
                            minLength={4}
                            value={payoutReference}
                            onChange={(e) => setPayoutReference(e.target.value)}
                            placeholder="Actual UTR / Transfer ID / Receipt #"
                            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                          />
                        </div>
                        {payoutProviderId && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                            <p className="text-xs font-semibold text-[#0F2342]">Select Pending Earnings to Settle:</p>
                            {pendingEarningsForSelectedProvider.length === 0 ? (
                              <p className="text-xs text-slate-500">No pending accrued earnings for this provider.</p>
                            ) : (
                              pendingEarningsForSelectedProvider.map((e) => (
                                <label key={e.id} className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                                  <span className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={selectedEarningIds.includes(e.id)}
                                      onChange={(ev) =>
                                        setSelectedEarningIds((prev) =>
                                          ev.target.checked ? [...prev, e.id] : prev.filter((id) => id !== e.id)
                                        )
                                      }
                                    />
                                    <span className="font-mono">{e.bookingCode}</span>
                                    <span>{e.serviceName}</span>
                                  </span>
                                  <span className="font-mono font-bold text-[#0F2342]">{formatINR(e.providerEarning)}</span>
                                </label>
                              ))
                            )}
                          </div>
                        )}
                        <input
                          value={payoutNotes}
                          onChange={(e) => setPayoutNotes(e.target.value)}
                          placeholder="Optional settlement note"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={selectedEarningIds.length === 0}
                          className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          Confirm Manual Payout
                        </button>
                      </form>
                    )}

                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                        Provider Earnings Ledger
                      </div>
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Provider</th>
                            <th className="px-4 py-3 font-semibold">Booking</th>
                            <th className="px-4 py-3 font-semibold">Gross</th>
                            <th className="px-4 py-3 font-semibold">Platform Fee</th>
                            <th className="px-4 py-3 font-semibold">Provider Share</th>
                            <th className="px-4 py-3 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.providerEarnings.map((e) => (
                            <tr key={e.id}>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-[#0F2342]">{e.providerName}</div>
                                <div className="text-[11px] text-slate-500">{e.cityName}</div>
                              </td>
                              <td className="px-4 py-3 font-mono text-xs">{e.bookingCode}</td>
                              <td className="px-4 py-3 font-mono tabular-nums">{formatINR(e.grossAmount)}</td>
                              <td className="px-4 py-3 font-mono tabular-nums text-slate-500">{formatINR(e.platformCommission)} ({e.platformPercent}%)</td>
                              <td className="px-4 py-3 font-mono tabular-nums font-bold text-[#0F2342]">{formatINR(e.providerEarning)}</td>
                              <td className="px-4 py-3"><StatusLabel status={e.commissionStatus} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <div className="px-5 py-3 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                        Confirmed Payouts History
                      </div>
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Date</th>
                            <th className="px-4 py-3 font-semibold">Provider</th>
                            <th className="px-4 py-3 font-semibold">Method</th>
                            <th className="px-4 py-3 font-semibold">Reference</th>
                            <th className="px-4 py-3 font-semibold">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.providerPayouts.map((po) => (
                            <tr key={po.id}>
                              <td className="px-4 py-3 font-mono text-xs">{formatDateShort(po.paidAt)}</td>
                              <td className="px-4 py-3 font-semibold text-[#0F2342]">{po.providerName}</td>
                              <td className="px-4 py-3 uppercase text-xs">{po.paymentMethod.replace('_', ' ')}</td>
                              <td className="px-4 py-3 font-mono text-xs">{po.paymentReference}</td>
                              <td className="px-4 py-3 font-mono font-bold text-emerald-700">{formatINR(po.amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'area_requests' && (
                  <div className="space-y-6">
                    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                      <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-bold text-[#0F2342]">
                        Customer Service Area Expansion Requests
                      </div>
                      {data.areaRequests.length === 0 ? (
                        <p className="p-5 text-sm text-slate-500">No expansion requests yet.</p>
                      ) : (
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-500">
                            <tr>
                              <th className="px-4 py-3 font-semibold">Requester</th>
                              <th className="px-4 py-3 font-semibold">City / Area</th>
                              <th className="px-4 py-3 font-semibold">Service Needed</th>
                              <th className="px-4 py-3 font-semibold">Status</th>
                              <th className="px-4 py-3 font-semibold text-right">Triage</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {data.areaRequests.map((r) => (
                              <tr key={r.id}>
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-[#0F2342]">{r.requesterName}</div>
                                  <div className="text-xs text-slate-500">{r.requesterPhone}</div>
                                </td>
                                <td className="px-4 py-3 text-xs">{r.cityName} — {r.areaName}</td>
                                <td className="px-4 py-3 text-xs">{r.serviceName}</td>
                                <td className="px-4 py-3"><StatusLabel status={r.status} /></td>
                                <td className="px-4 py-3 text-right">
                                  <select
                                    value={r.status}
                                    onChange={(e) => handleAreaRequestStatus(r.id, e.target.value as ServiceAreaRequestStatus)}
                                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                                  >
                                    <option value="Open">Open</option>
                                    <option value="Reviewed">Reviewed</option>
                                    <option value="Launched">Launched</option>
                                  </select>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>

                    {isSuperAdmin && (legacyProperties.length > 0 || legacyBookings.length > 0 || legacyPartners.length > 0) && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-5 space-y-4">
                        <h3 className="font-display text-sm font-bold text-amber-900">
                          Legacy Records Requiring Location Assignment
                        </h3>
                        {([
                          ...legacyProperties.map((p) => ({ type: 'property' as const, id: p.id, label: `Property: ${p.label} (${p.locality})` })),
                          ...legacyBookings.map((b) => ({ type: 'booking' as const, id: b.id, label: `Booking: ${b.bookingCode} (${b.propertyLocality})` })),
                          ...legacyPartners.map((p) => ({ type: 'partner' as const, id: p.id, label: `Provider: ${p.fullName}` })),
                        ]).map((item) => {
                          const key = `${item.type}:${item.id}`;
                          const draft = legacyDrafts[key] || { cityId: String(data.cities[0]?.id || 1), areaId: '' };
                          const selectedC = data.cities.find((c) => String(c.id) === draft.cityId);
                          return (
                            <div key={key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white border border-amber-200 p-3 text-xs">
                              <span className="font-semibold text-[#0F2342]">{item.label}</span>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={draft.cityId}
                                  onChange={(e) => setLegacyDrafts((prev) => ({ ...prev, [key]: { cityId: e.target.value, areaId: '' } }))}
                                  className="rounded border border-slate-300 px-2 py-1"
                                >
                                  {data.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                                <select
                                  value={draft.areaId}
                                  onChange={(e) => setLegacyDrafts((prev) => ({ ...prev, [key]: { ...draft, areaId: e.target.value } }))}
                                  className="rounded border border-slate-300 px-2 py-1"
                                >
                                  <option value="">Area (optional)</option>
                                  {(selectedC?.areas || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleAssignLegacyLocation(item.type, item.id)}
                                  className="rounded bg-[#0F2342] px-3 py-1 font-semibold text-white"
                                >
                                  Assign
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'complaints' && (
                  <div className="space-y-3">
                    {data.complaints.length === 0 ? (
                      <EmptyState title="No complaints" description="Customer support tickets will appear here." />
                    ) : (
                      data.complaints.map((c) => (
                        <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1 max-w-2xl">
                            <div className="flex items-center gap-3">
                              <h3 className="font-semibold text-[#0F2342]">{c.subject}</h3>
                              <StatusLabel status={c.status} />
                            </div>
                            <p className="text-xs text-slate-500">
                              {c.customerName} {c.cityName ? `· ${c.cityName}` : ''} {c.bookingCode ? `· ${c.bookingCode}` : ''} · {formatDateTimeShort(c.createdAt)}
                            </p>
                            <p className="text-sm text-slate-700">{c.description}</p>
                            {c.adminResponse && (
                              <p className="text-xs text-emerald-800 bg-emerald-50 rounded p-2"><strong>Response:</strong> {c.adminResponse}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingComplaint(c);
                              setCompStatus(c.status);
                              setCompResp(c.adminResponse);
                            }}
                            className="rounded-lg bg-[#0F2342] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#17325C]"
                          >
                            Respond
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {tab === 'logs' && (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Timestamp</th>
                          <th className="px-5 py-3 font-semibold">Admin</th>
                          <th className="px-5 py-3 font-semibold">Action</th>
                          <th className="px-5 py-3 font-semibold">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.logs.map((l) => (
                          <tr key={l.id}>
                            <td className="px-5 py-3 font-mono text-slate-500 whitespace-nowrap">{formatDateTimeShort(l.createdAt)}</td>
                            <td className="px-5 py-3 font-semibold text-[#0F2342]">{l.adminName}</td>
                            <td className="px-5 py-3 font-mono text-[#EA580C]">{l.action}</td>
                            <td className="px-5 py-3 text-slate-700">{l.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Assign Partner Modal with Smart Local Suggestions */}
      <Modal open={Boolean(assigningBooking)} onClose={() => setAssigningBooking(null)} title={`Assign Local Provider — ${assigningBooking?.bookingCode || ''}`}>
        <form onSubmit={handleAssignPartner} className="space-y-4">
          {assigningBooking && (
            <p className="text-xs text-slate-600 rounded-lg bg-slate-50 border border-slate-200 p-3">
              <strong>{assigningBooking.serviceName}</strong> in{' '}
              <strong>{assigningBooking.serviceAreaName || assigningBooking.propertyLocality}, {assigningBooking.cityName}</strong>.
              Cross-city and unapproved-area assignments are strictly blocked on the server.
            </p>
          )}
          {loadingSuggestions ? (
            <p className="text-xs text-slate-500">Finding matching local providers...</p>
          ) : suggestions.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#0F2342]">Recommended Local Matches</p>
              {suggestions.map((sg) => (
                <label
                  key={sg.providerId}
                  className={`flex items-center justify-between gap-3 rounded-lg border p-3 text-xs cursor-pointer ${
                    selectedPartnerId === String(sg.providerId) ? 'border-[#EA580C] bg-orange-50/40' : 'border-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="suggestedProvider"
                      checked={selectedPartnerId === String(sg.providerId)}
                      onChange={() => setSelectedPartnerId(String(sg.providerId))}
                    />
                    <span>
                      <strong className="text-[#0F2342]">{sg.fullName}</strong> — {sg.primarySkill}
                      <span className="block text-slate-500">
                        Areas: {sg.approvedAreaNames.join(', ')} · ★ {sg.ratingAvg || 'New'} · {sg.availabilityStatus}
                      </span>
                    </span>
                  </span>
                  <span className="font-mono text-[#EA580C] font-semibold">Match {sg.matchScore}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              No auto-matched provider found for this exact service &amp; area. You may pick another approved provider from the same city below if eligible.
            </p>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Or Select Approved Provider</label>
            <select
              required
              value={selectedPartnerId}
              onChange={(e) => setSelectedPartnerId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            >
              <option value="">Select provider...</option>
              {approvedPartners
                .filter((p) => !assigningBooking?.cityId || p.partnerProfile?.cityId === assigningBooking.cityId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} — {p.partnerProfile?.primarySkill} ({p.partnerProfile?.cityName || '—'})
                  </option>
                ))}
            </select>
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
            Confirm Assignment
          </button>
        </form>
      </Modal>

      {/* Edit/Create Service Modal */}
      <Modal open={Boolean(editingService)} onClose={() => setEditingService(null)} title={editingService?.id ? 'Edit Service' : 'Add Service'}>
        {editingService && (
          <form onSubmit={handleSaveService} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Service Name</label>
                <input required value={editingService.name || ''} onChange={(e) => setEditingService({ ...editingService, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select value={editingService.category || MARKETPLACE_CATEGORIES[0]} onChange={(e) => setEditingService({ ...editingService, category: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  {MARKETPLACE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Base Price (₹)</label>
                <input type="number" min={0} required value={editingService.basePrice ?? 0} onChange={(e) => setEditingService({ ...editingService, basePrice: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pricing Mode</label>
                <select value={editingService.pricingType || 'fixed'} onChange={(e) => setEditingService({ ...editingService, pricingType: e.target.value as PricingType })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="fixed">Fixed</option>
                  <option value="quotation">Quotation</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Price Unit</label>
                <input required value={editingService.priceUnit || ''} onChange={(e) => setEditingService({ ...editingService, priceUnit: e.target.value })} placeholder="per visit / starting / per sq ft" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Duration</label>
                <input required value={editingService.durationLabel || ''} onChange={(e) => setEditingService({ ...editingService, durationLabel: e.target.value })} placeholder="1–2 hrs" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Short Summary</label>
              <input required value={editingService.summary || ''} onChange={(e) => setEditingService({ ...editingService, summary: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Description</label>
              <textarea rows={3} required value={editingService.description || ''} onChange={(e) => setEditingService({ ...editingService, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={editingService.isActive ?? true} onChange={(e) => setEditingService({ ...editingService, isActive: e.target.checked })} className="h-4 w-4 rounded" />
              Active (visible on customer marketplace)
            </label>
            <button type="submit" className="w-full rounded-lg bg-[#EA580C] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
              Save Service
            </button>
          </form>
        )}
      </Modal>

      {/* Respond Complaint Modal */}
      <Modal open={Boolean(editingComplaint)} onClose={() => setEditingComplaint(null)} title="Respond to Complaint">
        <form onSubmit={handleResolveComplaint} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select value={compStatus} onChange={(e) => setCompStatus(e.target.value as ComplaintStatus)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="Open">Open</option>
              <option value="In Review">In Review</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Response</label>
            <textarea rows={3} required value={compResp} onChange={(e) => setCompResp(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#0F2342] py-2.5 text-sm font-semibold text-white hover:bg-[#17325C]">
            Save Update
          </button>
        </form>
      </Modal>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white min-h-16 pb-[env(safe-area-inset-bottom)] px-1" aria-label="Admin quick navigation">
        {([
          { id: 'overview', label: 'Home', icon: LayoutDashboard },
          { id: 'bookings', label: 'Bookings', icon: Briefcase },
          { id: 'partners', label: 'Providers', icon: ShieldCheck },
          { id: 'invoices', label: 'Invoices', icon: Receipt },
          { id: 'payouts', label: 'Payouts', icon: IndianRupee },
        ] as const).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
                tab === item.id ? 'text-[#EA580C]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
