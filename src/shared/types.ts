export type UserRole = 'customer' | 'partner' | 'admin';

export type BookingStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Partner Assigned'
  | 'Accepted'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled';

export const BOOKING_STATUS_FLOW: BookingStatus[] = [
  'Pending',
  'Confirmed',
  'Partner Assigned',
  'Accepted',
  'In Progress',
  'Completed',
  'Cancelled',
];

export type PartnerApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type PropertyType = 'independent_house' | 'apartment' | 'duplex' | 'commercial' | 'vacant_plot';
export type OccupancyStatus = 'occupied_self' | 'rented' | 'vacant';
export type InspectionCondition = 'Excellent' | 'Good' | 'Needs Attention' | 'Urgent Repair';
export type InvoiceStatus = 'Unpaid' | 'Verification Pending' | 'Paid' | 'Void';
export type PaymentMethod = 'upi_manual' | 'cash';
export type PaymentVerificationStatus = 'Pending Verification' | 'Verified' | 'Rejected';
export type SubscriptionStatus = 'Pending Payment' | 'Active' | 'Paused' | 'Cancelled';
export type ComplaintStatus = 'Open' | 'In Review' | 'Resolved' | 'Closed';

export interface SafeUser {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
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
    primarySkill: string;
    experienceYears: number;
    serviceArea: string;
    idProofType: string;
    idProofLast4: string;
    approvalStatus: PartnerApprovalStatus;
    verifiedAt: string | null;
    commissionRate: number;
    bio: string;
  };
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
  pincode: string;
  notes: string;
  photoUrl: string | null;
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
  priceUnit: string;
  durationLabel: string;
  isActive: boolean;
  sortOrder: number;
  imageUrl: string | null;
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
  serviceId: number;
  serviceName: string;
  serviceCategory: string;
  assignedPartnerId: number | null;
  assignedPartnerName: string | null;
  preferredDate: string;
  preferredSlot: string;
  status: BookingStatus;
  quotedAmount: number;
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
  grossAmount: number;
  commissionRate: number;
  platformFee: number;
  partnerPayout: number;
  payoutStatus: 'Pending' | 'Paid';
  paidAt: string | null;
  createdAt: string;
}

export interface NotificationRecord {
  id: number;
  userId: number;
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

export interface AdminOverviewStats {
  totalCustomers: number;
  totalProperties: number;
  totalBookings: number;
  pendingBookings: number;
  activeSubscriptions: number;
  monthlyRevenue: number;
  pendingPartnerApprovals: number;
  openComplaints: number;
  pendingPayments: number;
}

export interface CatalogResponse {
  dataMode: 'live' | 'demo';
  services: ServiceRecord[];
  plans: SubscriptionPlanRecord[];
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
    note: string;
  };
}
