export type UserRole = 'customer' | 'partner' | 'city_admin' | 'admin';

export type BookingStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Partner Assigned'
  | 'Accepted'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled'
  | 'Rejected';

export const BOOKING_STATUS_FLOW: BookingStatus[] = [
  'Pending',
  'Confirmed',
  'Partner Assigned',
  'Accepted',
  'In Progress',
  'Completed',
  'Cancelled',
  'Rejected',
];

export type MarketplaceCategory =
  | 'HOME MAINTENANCE'
  | 'HOME CLEANING'
  | 'PROPERTY MANAGEMENT'
  | 'OTHER SERVICES';

export const MARKETPLACE_CATEGORIES: MarketplaceCategory[] = [
  'HOME MAINTENANCE',
  'HOME CLEANING',
  'PROPERTY MANAGEMENT',
  'OTHER SERVICES',
];

export type PricingType = 'fixed' | 'quotation';
export type PartnerApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type ProviderAvailabilityStatus = 'available' | 'busy' | 'offline';
export type PropertyType = 'independent_house' | 'apartment' | 'duplex' | 'commercial' | 'vacant_plot';
export type OccupancyStatus = 'occupied_self' | 'rented' | 'vacant';
export type InspectionCondition = 'Excellent' | 'Good' | 'Needs Attention' | 'Urgent Repair';
export type InvoiceStatus = 'Unpaid' | 'Verification Pending' | 'Paid' | 'Void';
export type PaymentMethod = 'upi_manual' | 'cash';
export type PayoutMethod = 'upi' | 'bank_transfer' | 'cash';
export type PaymentVerificationStatus = 'Pending Verification' | 'Verified' | 'Rejected';
export type SubscriptionStatus = 'Pending Payment' | 'Active' | 'Paused' | 'Cancelled';
export type ComplaintStatus = 'Open' | 'In Review' | 'Resolved' | 'Closed';
export type CommissionScope = 'global' | 'city' | 'category' | 'provider';
export type ServiceAreaRequestStatus = 'Open' | 'Reviewed' | 'Launched';

export interface StateRecord {
  id: number;
  country: string;
  name: string;
  code: string;
  isActive: boolean;
}

export interface PincodeRecord {
  id: number;
  cityId: number;
  serviceAreaId: number;
  code: string;
  isActive: boolean;
}

export interface ServiceAreaRecord {
  id: number;
  cityId: number;
  name: string;
  slug: string;
  isActive: boolean;
  pincodes: string[];
}

export interface CityRecord {
  id: number;
  stateId: number;
  stateName: string;
  country: string;
  name: string;
  slug: string;
  isActive: boolean;
  launchOrder: number;
  areas: ServiceAreaRecord[];
  activeProvidersCount?: number;
  activeServicesCount?: number;
}

export interface LocationPreference {
  country: string;
  stateId: number;
  stateName: string;
  cityId: number;
  cityName: string;
  serviceAreaId: number | null;
  serviceAreaName: string | null;
  pincode: string | null;
}

export interface CityAdminPermissions {
  canApproveProviders: boolean;
  canManagePricing: boolean;
  canManageComplaints: boolean;
}

export interface CityAdminRecord {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  phone: string;
  cityId: number;
  cityName: string;
  permissions: CityAdminPermissions;
  isActive: boolean;
  createdAt: string;
}

export interface ProviderServiceOffer {
  serviceId: number;
  serviceName: string;
  category: string;
  customPrice: number | null;
  pricingType: PricingType;
  isActive: boolean;
}

export interface ProviderServiceAreaRecord {
  cityId: number;
  cityName: string;
  serviceAreaId: number;
  serviceAreaName: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
}

export interface ProviderAvailabilitySlot {
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  startTime: string;
  endTime: string;
  isAvailable: boolean;
}

export interface SafeUser {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  cityAdminProfile?: {
    cityId: number;
    cityName: string;
    permissions: CityAdminPermissions;
  };
  customerProfile?: {
    addressLine: string;
    city: string;
    state: string;
    pincode: string;
    alternatePhone: string;
    isNriOrOutstation: boolean;
    emergencyContact: string;
  };
  partnerProfile?: {
    cityId: number | null;
    cityName: string | null;
    primarySkill: string;
    experienceYears: number;
    serviceArea: string;
    serviceAreas: ProviderServiceAreaRecord[];
    servicesOffered: ProviderServiceOffer[];
    idProofType: string;
    idProofLast4: string;
    approvalStatus: PartnerApprovalStatus;
    verifiedAt: string | null;
    commissionRate: number;
    bio: string;
    profilePhotoUrl: string | null;
    bankAccountName: string;
    bankAccountLast4: string;
    ifscCode: string;
    upiId: string;
    workingHours: string;
    availabilityStatus: ProviderAvailabilityStatus;
    availabilitySlots: ProviderAvailabilitySlot[];
    needsLocationReview: boolean;
    ratingAvg?: number;
    ratingCount?: number;
    effectiveCommission?: EffectiveCommissionInfo;
  };
}

export interface EffectiveCommissionInfo {
  platformPercent: number;
  providerPercent: number;
  description: string;
  hasCategoryOverrides?: boolean;
}

/** Public-safe provider summary shown on marketplace pages (no phone/email/bank/ID data) */
export interface PublicProviderCard {
  id: number;
  fullName: string;
  profilePhotoUrl: string | null;
  primarySkill: string;
  experienceYears: number;
  bio: string;
  cityId: number;
  cityName: string;
  approvedAreaNames: string[];
  serviceIds: number[];
  serviceNames: string[];
  startingPrice: number;
  pricingType: PricingType;
  workingHours: string;
  availabilityStatus: ProviderAvailabilityStatus;
  ratingAvg: number;
  ratingCount: number;
  completedJobs: number;
  isVerified: boolean;
}

export interface PropertyRecord {
  id: number;
  customerId: number;
  customerName?: string;
  label: string;
  propertyType: PropertyType;
  areaSqft: number;
  bedrooms: number;
  occupancyStatus: OccupancyStatus;
  addressLine: string;
  locality: string;
  city: string;
  cityId: number | null;
  serviceAreaId: number | null;
  serviceAreaName?: string | null;
  pincode: string;
  notes: string;
  photoUrl: string | null;
  needsLocationReview?: boolean;
  createdAt: string;
}

export interface ServiceRecord {
  id: number;
  slug: string;
  name: string;
  category: string;
  summary: string;
  description: string;
  basePrice: number;
  cityPrice?: number;
  priceUnit: string;
  pricingType: PricingType;
  durationLabel: string;
  isActive: boolean;
  isAvailableInCity?: boolean;
  sortOrder: number;
  imageUrl: string | null;
  providerCountInArea?: number;
}

export interface CityServicePricingRecord {
  cityId: number;
  cityName: string;
  serviceId: number;
  serviceName: string;
  category: string;
  isAvailable: boolean;
  startingPrice: number;
  pricingType: PricingType;
}

export interface SubscriptionPlanRecord {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  priceMin: number;
  priceMax: number;
  defaultMonthlyPrice: number;
  features: string[];
  isActive: boolean;
}

export interface BookingStatusHistoryEntry {
  id: number;
  bookingId: number;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  changedByName: string;
  changedByRole: UserRole;
  note: string;
  changedAt: string;
}

export interface BookingRecord {
  id: number;
  bookingCode: string;
  customerId: number;
  customerName: string;
  customerPhone: string;
  propertyId: number;
  propertyLabel: string;
  propertyAddress: string;
  propertyLocality: string;
  cityId: number | null;
  cityName: string | null;
  serviceAreaId: number | null;
  serviceAreaName: string | null;
  serviceId: number;
  serviceName: string;
  serviceCategory: string;
  assignedPartnerId: number | null;
  assignedPartnerName: string | null;
  preferredDate: string;
  preferredSlot: string;
  status: BookingStatus;
  quotedAmount: number;
  pricingType: PricingType;
  needsLocationReview?: boolean;
  customerNotes: string;
  completionNotes: string;
  beforePhotoUrl: string | null;
  afterPhotoUrl: string | null;
  createdAt: string;
  updatedAt: string;
  history: BookingStatusHistoryEntry[];
  review?: {
    rating: number;
    comment: string;
    createdAt: string;
  } | null;
}

export interface SubscriptionRecord {
  id: number;
  customerId: number;
  customerName: string;
  propertyId: number;
  propertyLabel: string;
  cityId?: number | null;
  cityName?: string | null;
  planId: number;
  planName: string;
  monthlyFee: number;
  billingCycleStart: string;
  nextDueDate: string;
  status: SubscriptionStatus;
  paymentMethod: PaymentMethod;
  paymentReference: string;
  createdAt: string;
}

export interface InspectionPhotoRecord {
  id: number;
  reportId: number;
  photoUrl: string;
  caption: string;
  createdAt: string;
}

export interface InspectionReportRecord {
  id: number;
  bookingId: number | null;
  propertyId: number;
  propertyLabel: string;
  propertyLocality: string;
  cityName?: string | null;
  customerId: number;
  customerName: string;
  inspectorId: number;
  inspectorName: string;
  inspectionDate: string;
  overallCondition: InspectionCondition;
  doorsWindowsStatus: string;
  electricalIssues: string;
  plumbingIssues: string;
  waterLeakageStatus: string;
  cleanlinessStatus: string;
  generalObservations: string;
  inspectorNotes: string;
  photos: InspectionPhotoRecord[];
  createdAt: string;
}

export interface PaymentRecord {
  id: number;
  invoiceId: number;
  customerId: number;
  amount: number;
  method: PaymentMethod;
  utrOrReference: string;
  verificationStatus: PaymentVerificationStatus;
  verifiedByName: string | null;
  verifiedAt: string | null;
  notes: string;
  createdAt: string;
}

export interface InvoiceRecord {
  id: number;
  invoiceNumber: string;
  customerId: number;
  customerName: string;
  bookingId: number | null;
  subscriptionId: number | null;
  cityId?: number | null;
  cityName?: string | null;
  description: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  status: InvoiceStatus;
  dueDate: string;
  paidAt: string | null;
  createdAt: string;
  payments: PaymentRecord[];
}

export interface PartnerCommissionRecord {
  id: number;
  partnerId: number;
  partnerName: string;
  bookingId: number;
  bookingCode: string;
  serviceName: string;
  cityId?: number | null;
  cityName?: string | null;
  grossAmount: number;
  commissionRate: number;
  platformFee: number;
  partnerPayout: number;
  commissionRuleDesc?: string;
  payoutStatus: 'Pending' | 'Paid';
  paidAt: string | null;
  createdAt: string;
}

export interface CommissionRuleRecord {
  id: number;
  scope: CommissionScope;
  cityId: number | null;
  cityName: string | null;
  category: string | null;
  providerId: number | null;
  providerName: string | null;
  platformPercent: number;
  providerPercent: number;
  label: string;
  isActive: boolean;
  createdAt: string;
}

export interface ProviderEarningRecord {
  id: number;
  bookingId: number;
  bookingCode: string;
  serviceName: string;
  providerId: number;
  providerName: string;
  cityId: number | null;
  cityName: string | null;
  grossAmount: number;
  platformPercent: number;
  platformCommission: number;
  providerEarning: number;
  commissionRuleDesc: string;
  paymentStatus: 'Pending' | 'Paid';
  commissionStatus: 'Accrued' | 'Settled';
  payoutId: number | null;
  createdAt: string;
}

export interface ProviderPayoutRecord {
  id: number;
  providerId: number;
  providerName: string;
  cityId: number | null;
  cityName: string | null;
  amount: number;
  paymentMethod: PayoutMethod;
  paymentReference: string;
  confirmedByName: string;
  notes: string;
  paidAt: string;
}

export interface ServiceAreaRequestRecord {
  id: number;
  userId: number | null;
  requesterName: string;
  requesterPhone: string;
  cityId: number | null;
  cityName: string;
  serviceAreaId: number | null;
  areaName: string;
  serviceId: number | null;
  serviceName: string;
  notes: string;
  status: ServiceAreaRequestStatus;
  createdAt: string;
}

export interface NotificationRecord {
  id: number;
  userId: number;
  cityId?: number | null;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface ComplaintRecord {
  id: number;
  customerId: number;
  customerName: string;
  bookingId: number | null;
  bookingCode: string | null;
  cityId?: number | null;
  cityName?: string | null;
  subject: string;
  description: string;
  status: ComplaintStatus;
  adminResponse: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AdminActivityLogRecord {
  id: number;
  adminId: number;
  adminName: string;
  action: string;
  entityType: string;
  entityId: number | null;
  details: string;
  createdAt: string;
}

export interface CityRevenueSummary {
  cityId: number;
  cityName: string;
  bookingsCount: number;
  completedBookings: number;
  grossRevenue: number;
  platformCommission: number;
  providerEarnings: number;
  activeProviders: number;
  activeCustomers: number;
}

export interface ProviderSuggestion {
  providerId: number;
  fullName: string;
  primarySkill: string;
  ratingAvg: number;
  completedJobs: number;
  availabilityStatus: ProviderAvailabilityStatus;
  workingHours: string;
  approvedAreaNames: string[];
  customPrice: number | null;
  pricingType: PricingType;
  matchScore: number;
}

export interface AdminOverviewStats {
  totalCustomers: number;
  totalProperties: number;
  totalBookings: number;
  pendingBookings: number;
  activeSubscriptions: number;
  monthlyRevenue: number;
  totalPlatformCommission: number;
  pendingPartnerApprovals: number;
  openComplaints: number;
  pendingPayments: number;
  activeCities: number;
  totalProviders: number;
  openAreaRequests: number;
  legacyReviewCount: number;
}

export interface CatalogResponse {
  dataMode: 'live' | 'demo';
  services: ServiceRecord[];
  categories: MarketplaceCategory[];
  plans: SubscriptionPlanRecord[];
  cities: CityRecord[];
  providers: PublicProviderCard[];
  recentReviews: {
    id: number;
    customerName: string;
    cityName: string;
    serviceName: string;
    providerName: string;
    rating: number;
    comment: string;
    createdAt: string;
  }[];
  whatsappNumber: string;
  upiId: string;
  upiMerchantName: string;
}

export interface AuthStatusResponse {
  dataMode: 'live' | 'demo';
  adminSetupRequired: boolean;
  adminSetupTokenRequired: boolean;
  user: SafeUser | null;
  demoHints?: {
    customerEmail: string;
    partnerEmail: string;
    cityAdminEmail?: string;
    note: string;
  };
}
