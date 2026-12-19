import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type {
  AdminActivityLogRecord,
  AdminOverviewStats,
  BookingRecord,
  BookingStatus,
  ComplaintRecord,
  ComplaintStatus,
  InspectionCondition,
  InspectionReportRecord,
  InvoiceRecord,
  NotificationRecord,
  PartnerApprovalStatus,
  PartnerCommissionRecord,
  PaymentMethod,
  PropertyRecord,
  SafeUser,
  ServiceRecord,
  SubscriptionPlanRecord,
  SubscriptionRecord,
  SubscriptionStatus,
  UserRole,
} from '../../src/shared/types.ts';
import { ADMIN_ENV, BCRYPT_ROUNDS, formatDateISO, formatDateOnly } from '../config.ts';

interface InternalUser extends SafeUser {
  passwordHash: string;
}

interface InternalSession {
  id: string;
  userId: number;
  expiresAt: number;
}

const IMAGE_INSPECTION = '/src/assets/images/service_inspection_1797656572535.jpg';
const IMAGE_CLEANING = '/src/assets/images/service_cleaning_1797656573894.jpg';
const IMAGE_AC = '/src/assets/images/service_ac_maintenance_1797656574348.jpg';
const IMAGE_PLUMBING = '/src/assets/images/service_plumbing_electrical_1797656574137.jpg';
const IMAGE_WATCH = '/src/assets/images/partner_property_care_1797656575296.jpg';
const IMAGE_HERO = '/src/assets/images/hero_dibrugarh_home_1797656572749.jpg';

const INITIAL_SERVICES: ServiceRecord[] = [
  {
    id: 1,
    slug: 'property-inspection',
    name: 'Property Inspection',
    category: 'Property Care',
    summary: 'Structured 10-point checkup with photographs and a written condition report.',
    description:
      'Ideal for outstation and NRI homeowners in Dibrugarh. Covers doors, windows, dampness, water leakage, visible electrical panels, plumbing joints, cleanliness, and perimeter security with time-stamped photos.',
    basePrice: 899,
    priceUnit: 'per visit',
    durationLabel: '90 mins',
    isActive: true,
    sortOrder: 1,
    imageUrl: IMAGE_INSPECTION,
  },
  {
    id: 2,
    slug: 'monthly-property-watch',
    name: 'Monthly Property Watch',
    category: 'Property Care',
    summary: 'Scheduled monthly site visits, ventilation, meter readings, and photo updates.',
    description:
      'Dedicated local field caretaker visits your locked home or plot in Dibrugarh every month, checks locks and drainage, airs out rooms, records electricity meter readings, and shares an inspection report.',
    basePrice: 699,
    priceUnit: 'per month',
    durationLabel: 'Monthly',
    isActive: true,
    sortOrder: 2,
    imageUrl: IMAGE_WATCH,
  },
  {
    id: 3,
    slug: 'complete-property-management',
    name: 'Complete Property Management',
    category: 'Property Care',
    summary: 'End-to-end upkeep, vendor coordination, tenant checks, and rent readiness.',
    description:
      'Comprehensive care for residential and rental owners. Includes regular inspections, preventive maintenance scheduling, tenant move-in documentation, bill reminders, and priority repairs.',
    basePrice: 1999,
    priceUnit: 'per month',
    durationLabel: 'Ongoing',
    isActive: true,
    sortOrder: 3,
    imageUrl: IMAGE_HERO,
  },
  {
    id: 4,
    slug: 'plumbing',
    name: 'Plumbing',
    category: 'Repairs & Maintenance',
    summary: 'Leak repairs, tap replacements, pipeline flushing, and bathroom fixture fitting.',
    description:
      'Verified Dibrugarh plumbers for overhead tank overflow fixes, concealed leak detection, commode and sink servicing, motor valve repairs, and new bathroom fitting installations.',
    basePrice: 399,
    priceUnit: 'starting',
    durationLabel: '1–2 hrs',
    isActive: true,
    sortOrder: 4,
    imageUrl: IMAGE_PLUMBING,
  },
  {
    id: 5,
    slug: 'electrical-repairs',
    name: 'Electrical Repairs',
    category: 'Repairs & Maintenance',
    summary: 'MCB faults, switchboard replacement, inverter wiring, and appliance points.',
    description:
      'Licensed local electricians addressing short circuits, earthing checks, ceiling fan installation, LED lighting upgrades, distribution board servicing, and surge protection.',
    basePrice: 349,
    priceUnit: 'starting',
    durationLabel: '1–2 hrs',
    isActive: true,
    sortOrder: 5,
    imageUrl: null,
  },
  {
    id: 6,
    slug: 'ac-servicing',
    name: 'AC Servicing',
    category: 'Appliances & Cooling',
    summary: 'Foam-jet coil cleaning, drain clearance, filter wash, and cooling check.',
    description:
      'Thorough servicing for split and window ACs built for humid Assam summers. Includes indoor/outdoor unit jet cleaning, condenser fin inspection, and gas pressure diagnosis.',
    basePrice: 599,
    priceUnit: 'per unit',
    durationLabel: '60 mins',
    isActive: true,
    sortOrder: 6,
    imageUrl: IMAGE_AC,
  },
  {
    id: 7,
    slug: 'home-cleaning',
    name: 'Home Cleaning',
    category: 'Cleaning',
    summary: 'Deep floor scrubbing, kitchen degreasing, bathroom descaling, and balcony wash.',
    description:
      'Trained crew equipped with safe cleaning agents for occupied or vacant flats and bungalows across Graham Bazar, Chowkidinghee, Boiragimoth, and surrounding localities.',
    basePrice: 1499,
    priceUnit: 'starting',
    durationLabel: '3–5 hrs',
    isActive: true,
    sortOrder: 7,
    imageUrl: IMAGE_CLEANING,
  },
  {
    id: 8,
    slug: 'painting',
    name: 'Painting',
    category: 'Renovation',
    summary: 'Interior wall repainting, dampness primer treatment, and exterior touch-ups.',
    description:
      'Moisture-resistant primers and smooth emulsion finishes tailored for Dibrugarh monsoon conditions. Includes surface sanding, crack filling, masking, and tidy post-job cleanup.',
    basePrice: 18,
    priceUnit: 'per sq ft',
    durationLabel: 'Project',
    isActive: true,
    sortOrder: 8,
    imageUrl: null,
  },
  {
    id: 9,
    slug: 'appliance-repair',
    name: 'Appliance Repair',
    category: 'Appliances & Cooling',
    summary: 'Servicing for washing machines, refrigerators, geysers, and RO purifiers.',
    description:
      'Transparent doorstep diagnosis and repair for everyday household appliances with upfront labour pricing before work begins.',
    basePrice: 449,
    priceUnit: 'inspection',
    durationLabel: '1–2 hrs',
    isActive: true,
    sortOrder: 9,
    imageUrl: null,
  },
  {
    id: 10,
    slug: 'rental-move-prep',
    name: 'Rental Move-in / Move-out Preparation',
    category: 'Property Care',
    summary: 'Handover cleaning, minor repairs, paint touch-up, and photo inventory report.',
    description:
      'Prepare your flat or house quickly between tenancies. Combines deep cleaning, plumbing and electrical checks, key handover checklist, and baseline condition photos.',
    basePrice: 2499,
    priceUnit: 'starting',
    durationLabel: 'Full day',
    isActive: true,
    sortOrder: 10,
    imageUrl: null,
  },
];

const INITIAL_PLANS: SubscriptionPlanRecord[] = [
  {
    id: 1,
    slug: 'property-watch',
    name: 'Property Watch',
    tagline: 'For vacant homes, apartments, and outstation owners needing reliable eyes on the ground.',
    priceMin: 499,
    priceMax: 999,
    defaultMonthlyPrice: 699,
    features: [
      '1 scheduled site visit every month by a verified inspector',
      'Doors, locks, windows, and roof/ceiling leakage check',
      'Written inspection report with site photographs',
      'Electricity & water meter snapshot on your dashboard',
      'Direct WhatsApp desk for urgent site follow-ups',
    ],
    isActive: true,
  },
  {
    id: 2,
    slug: 'property-management',
    name: 'Property Management',
    tagline: 'For families and landlords wanting complete upkeep and tenant coordination.',
    priceMin: 1499,
    priceMax: 2499,
    defaultMonthlyPrice: 1999,
    features: [
      '2 scheduled visits every month with detailed 10-point reports',
      'Priority dispatch for plumbers, electricians, and cleaners',
      'Tenant move-in / move-out condition checklist & archive',
      'Seasonal preventive checks before and after Assam monsoons',
      'Monthly invoices supporting cash or verified UPI payment',
    ],
    isActive: true,
  },
];

export class DemoDataStore {
  readonly mode: 'demo' = 'demo';
  private nextId = {
    user: 10,
    property: 10,
    service: 20,
    booking: 10,
    history: 40,
    subscription: 10,
    inspection: 10,
    photo: 20,
    invoice: 10,
    payment: 10,
    commission: 10,
    notification: 20,
    complaint: 10,
    log: 20,
  };

  users: InternalUser[] = [];
  sessions = new Map<string, InternalSession>();
  properties: PropertyRecord[] = [];
  services: ServiceRecord[] = [];
  plans: SubscriptionPlanRecord[] = [];
  bookings: BookingRecord[] = [];
  subscriptions: SubscriptionRecord[] = [];
  inspections: InspectionReportRecord[] = [];
  invoices: InvoiceRecord[] = [];
  commissions: PartnerCommissionRecord[] = [];
  notifications: NotificationRecord[] = [];
  complaints: ComplaintRecord[] = [];
  logs: AdminActivityLogRecord[] = [];

  constructor() {
    this.seed();
  }

  private seed() {
    const now = formatDateISO();
    const demoPassHash = bcrypt.hashSync('Demo@1234', 10);

    this.services = INITIAL_SERVICES.map((s) => ({ ...s }));
    this.plans = INITIAL_PLANS.map((p) => ({ ...p, features: [...p.features] }));

    // If ADMIN_EMAIL + ADMIN_PASSWORD env vars exist, seed admin immediately.
    // Otherwise admin account is claimed via one-time inline setup form.
    if (ADMIN_ENV.email && ADMIN_ENV.password) {
      this.users.push({
        id: 1,
        fullName: ADMIN_ENV.name,
        email: ADMIN_ENV.email,
        phone: '+91 94350 00000',
        role: 'admin',
        isActive: true,
        createdAt: now,
        passwordHash: bcrypt.hashSync(ADMIN_ENV.password, 10),
      });
    }

    // Sample Customers (clearly labeled as preview/demo data in UI)
    this.users.push(
      {
        id: 2,
        fullName: 'Ananya Baruah',
        email: 'ananya.baruah@example.in',
        phone: '+91 98640 11223',
        role: 'customer',
        isActive: true,
        createdAt: '2026-10-12T09:15:00.000Z',
        passwordHash: demoPassHash,
        customerProfile: {
          addressLine: 'House 14, Milan Nagar Lane 2',
          city: 'Dibrugarh',
          state: 'Assam',
          pincode: '786003',
          alternatePhone: '+91 94351 22334',
          isNriOrOutstation: true,
          emergencyContact: 'Pranab Baruah (+91 98640 55661)',
        },
      },
      {
        id: 3,
        fullName: 'Rohan Saikia',
        email: 'rohan.saikia@example.in',
        phone: '+91 97060 33445',
        role: 'customer',
        isActive: true,
        createdAt: '2026-11-04T11:30:00.000Z',
        passwordHash: demoPassHash,
        customerProfile: {
          addressLine: 'Flat 3B, Brahmaputra Residency',
          city: 'Dibrugarh',
          state: 'Assam',
          pincode: '786001',
          alternatePhone: '',
          isNriOrOutstation: false,
          emergencyContact: 'Meera Saikia (+91 97060 11220)',
        },
      },
      // Sample Service Partners
      {
        id: 4,
        fullName: 'Bikash Chetia',
        email: 'bikash.partner@example.in',
        phone: '+91 99540 77889',
        role: 'partner',
        isActive: true,
        createdAt: '2026-09-20T08:00:00.000Z',
        passwordHash: demoPassHash,
        partnerProfile: {
          primarySkill: 'Property Inspection & Electrical',
          experienceYears: 8,
          serviceArea: 'Chowkidinghee, Milan Nagar, Boiragimoth',
          idProofType: 'Aadhaar',
          idProofLast4: '4821',
          approvalStatus: 'approved',
          verifiedAt: '2026-09-22T10:30:00.000Z',
          commissionRate: 18,
          bio: 'Certified electrical supervisor and field inspector serving Dibrugarh residences for 8 years.',
        },
      },
      {
        id: 5,
        fullName: 'Dipankar Hazarika',
        email: 'dipankar.partner@example.in',
        phone: '+91 94354 66778',
        role: 'partner',
        isActive: true,
        createdAt: '2026-12-08T14:20:00.000Z',
        passwordHash: demoPassHash,
        partnerProfile: {
          primarySkill: 'Plumbing & AC Servicing',
          experienceYears: 6,
          serviceArea: 'Graham Bazar, Amolapatty, Mancotta',
          idProofType: 'PAN',
          idProofLast4: '934K',
          approvalStatus: 'pending',
          verifiedAt: null,
          commissionRate: 18,
          bio: 'Experienced split AC technician and residential plumber applying for GharSathi verification.',
        },
      }
    );

    this.properties.push(
      {
        id: 1,
        customerId: 2,
        customerName: 'Ananya Baruah',
        label: 'Milan Nagar Ancestral Home',
        propertyType: 'independent_house',
        areaSqft: 2400,
        bedrooms: 4,
        occupancyStatus: 'vacant',
        addressLine: 'House 14, Milan Nagar Lane 2, Near Durga Puja Field',
        locality: 'Milan Nagar',
        city: 'Dibrugarh',
        pincode: '786003',
        notes: 'Keys held at GharSathi Dibrugarh office. Main gate padlock code shared on call.',
        photoUrl: IMAGE_HERO,
        createdAt: '2026-10-14T10:00:00.000Z',
      },
      {
        id: 2,
        customerId: 3,
        customerName: 'Rohan Saikia',
        label: 'Chowkidinghee 2BHK Rental Flat',
        propertyType: 'apartment',
        areaSqft: 1150,
        bedrooms: 2,
        occupancyStatus: 'rented',
        addressLine: 'Flat 3B, Brahmaputra Residency, Chowkidinghee',
        locality: 'Chowkidinghee',
        city: 'Dibrugarh',
        pincode: '786001',
        notes: 'Coordinate with tenant before scheduled visit.',
        photoUrl: IMAGE_CLEANING,
        createdAt: '2026-11-05T12:10:00.000Z',
      }
    );

    this.bookings.push(
      {
        id: 1,
        bookingCode: 'GS-2026-101',
        customerId: 2,
        customerName: 'Ananya Baruah',
        customerPhone: '+91 98640 11223',
        propertyId: 1,
        propertyLabel: 'Milan Nagar Ancestral Home',
        propertyAddress: 'House 14, Milan Nagar Lane 2',
        propertyLocality: 'Milan Nagar',
        serviceId: 1,
        serviceName: 'Property Inspection',
        serviceCategory: 'Property Care',
        assignedPartnerId: 4,
        assignedPartnerName: 'Bikash Chetia',
        preferredDate: '2026-12-10',
        preferredSlot: '10:00 AM – 12:00 PM',
        status: 'Completed',
        quotedAmount: 899,
        customerNotes: 'Please inspect rear verandah wall for post-rain dampness.',
        completionNotes: 'Inspection completed. Minor hairline damp patch noted on rear verandah cornice. Main locks and electrical DB healthy.',
        beforePhotoUrl: IMAGE_INSPECTION,
        afterPhotoUrl: IMAGE_HERO,
        createdAt: '2026-12-06T08:30:00.000Z',
        updatedAt: '2026-12-10T11:45:00.000Z',
        history: [
          {
            id: 1,
            bookingId: 1,
            fromStatus: null,
            toStatus: 'Pending',
            changedByName: 'Ananya Baruah',
            changedByRole: 'customer',
            note: 'Service request submitted',
            changedAt: '2026-12-06T08:30:00.000Z',
          },
          {
            id: 2,
            bookingId: 1,
            fromStatus: 'Pending',
            toStatus: 'Confirmed',
            changedByName: 'GharSathi Operations',
            changedByRole: 'admin',
            note: 'Date and slot confirmed',
            changedAt: '2026-12-06T12:00:00.000Z',
          },
          {
            id: 3,
            bookingId: 1,
            fromStatus: 'Confirmed',
            toStatus: 'Partner Assigned',
            changedByName: 'GharSathi Operations',
            changedByRole: 'admin',
            note: 'Assigned to Bikash Chetia',
            changedAt: '2026-12-07T09:15:00.000Z',
          },
          {
            id: 4,
            bookingId: 1,
            fromStatus: 'Partner Assigned',
            toStatus: 'Accepted',
            changedByName: 'Bikash Chetia',
            changedByRole: 'partner',
            note: 'Accepted visit schedule',
            changedAt: '2026-12-07T10:05:00.000Z',
          },
          {
            id: 5,
            bookingId: 1,
            fromStatus: 'Accepted',
            toStatus: 'In Progress',
            changedByName: 'Bikash Chetia',
            changedByRole: 'partner',
            note: 'Reached property and began 10-point check',
            changedAt: '2026-12-10T10:08:00.000Z',
          },
          {
            id: 6,
            bookingId: 1,
            fromStatus: 'In Progress',
            toStatus: 'Completed',
            changedByName: 'Bikash Chetia',
            changedByRole: 'partner',
            note: 'Report and photos submitted',
            changedAt: '2026-12-10T11:45:00.000Z',
          },
        ],
        review: {
          rating: 5,
          comment: 'Very detailed photo report. Gives our family in Bengaluru real peace of mind.',
          createdAt: '2026-12-11T09:00:00.000Z',
        },
      },
      {
        id: 2,
        bookingCode: 'GS-2026-102',
        customerId: 3,
        customerName: 'Rohan Saikia',
        customerPhone: '+91 97060 33445',
        propertyId: 2,
        propertyLabel: 'Chowkidinghee 2BHK Rental Flat',
        propertyAddress: 'Flat 3B, Brahmaputra Residency',
        propertyLocality: 'Chowkidinghee',
        serviceId: 6,
        serviceName: 'AC Servicing',
        serviceCategory: 'Appliances & Cooling',
        assignedPartnerId: 4,
        assignedPartnerName: 'Bikash Chetia',
        preferredDate: '2026-12-20',
        preferredSlot: '02:00 PM – 04:00 PM',
        status: 'Partner Assigned',
        quotedAmount: 599,
        customerNotes: 'Master bedroom 1.5T split AC foam-jet wash.',
        completionNotes: '',
        beforePhotoUrl: null,
        afterPhotoUrl: null,
        createdAt: '2026-12-16T15:10:00.000Z',
        updatedAt: '2026-12-17T09:00:00.000Z',
        history: [
          {
            id: 7,
            bookingId: 2,
            fromStatus: null,
            toStatus: 'Pending',
            changedByName: 'Rohan Saikia',
            changedByRole: 'customer',
            note: 'Service request submitted',
            changedAt: '2026-12-16T15:10:00.000Z',
          },
          {
            id: 8,
            bookingId: 2,
            fromStatus: 'Pending',
            toStatus: 'Partner Assigned',
            changedByName: 'GharSathi Operations',
            changedByRole: 'admin',
            note: 'Assigned to Bikash Chetia',
            changedAt: '2026-12-17T09:00:00.000Z',
          },
        ],
        review: null,
      },
      {
        id: 3,
        bookingCode: 'GS-2026-103',
        customerId: 2,
        customerName: 'Ananya Baruah',
        customerPhone: '+91 98640 11223',
        propertyId: 1,
        propertyLabel: 'Milan Nagar Ancestral Home',
        propertyAddress: 'House 14, Milan Nagar Lane 2',
        propertyLocality: 'Milan Nagar',
        serviceId: 4,
        serviceName: 'Plumbing',
        serviceCategory: 'Repairs & Maintenance',
        assignedPartnerId: null,
        assignedPartnerName: null,
        preferredDate: '2026-12-22',
        preferredSlot: '09:00 AM – 11:00 AM',
        status: 'Pending',
        quotedAmount: 399,
        customerNotes: 'Overhead tank float valve replacement needed before guests arrive.',
        completionNotes: '',
        beforePhotoUrl: null,
        afterPhotoUrl: null,
        createdAt: '2026-12-18T11:20:00.000Z',
        updatedAt: '2026-12-18T11:20:00.000Z',
        history: [
          {
            id: 9,
            bookingId: 3,
            fromStatus: null,
            toStatus: 'Pending',
            changedByName: 'Ananya Baruah',
            changedByRole: 'customer',
            note: 'Service request submitted',
            changedAt: '2026-12-18T11:20:00.000Z',
          },
        ],
        review: null,
      }
    );

    this.subscriptions.push({
      id: 1,
      customerId: 2,
      customerName: 'Ananya Baruah',
      propertyId: 1,
      propertyLabel: 'Milan Nagar Ancestral Home',
      planId: 1,
      planName: 'Property Watch',
      monthlyFee: 699,
      billingCycleStart: '2026-11-01',
      nextDueDate: '2027-01-01',
      status: 'Active',
      paymentMethod: 'upi_manual',
      paymentReference: 'UPI431298765421',
      createdAt: '2026-11-01T10:00:00.000Z',
    });

    this.inspections.push({
      id: 1,
      bookingId: 1,
      propertyId: 1,
      propertyLabel: 'Milan Nagar Ancestral Home',
      propertyLocality: 'Milan Nagar',
      customerId: 2,
      customerName: 'Ananya Baruah',
      inspectorId: 4,
      inspectorName: 'Bikash Chetia',
      inspectionDate: '2026-12-10',
      overallCondition: 'Good',
      doorsWindowsStatus: 'All teak doors, tower bolts, and brass padlock intact. Sliding kitchen window latch slightly stiff.',
      electricalIssues: 'Main DB box clean; no tripped MCBs or burnt sockets detected. Inverter battery distilled water low.',
      plumbingIssues: 'Kitchen sink trap dry and leak-free. Overhead tank float valve drips slowly when full.',
      waterLeakageStatus: 'Minor damp patch (~1 ft) on rear verandah cornice; terrace slope drains properly.',
      cleanlinessStatus: 'Rooms aired out and swept. Front courtyard leaf litter cleared.',
      generalObservations: 'Compound boundary wall intact. Electricity meter reading recorded at 14,826 kWh.',
      inspectorNotes: 'Recommend replacing overhead tank float valve and topping up inverter battery before January.',
      photos: [
        {
          id: 1,
          reportId: 1,
          photoUrl: IMAGE_INSPECTION,
          caption: 'Living room window lock and interior wall check',
          createdAt: '2026-12-10T11:20:00.000Z',
        },
        {
          id: 2,
          reportId: 1,
          photoUrl: IMAGE_HERO,
          caption: 'Exterior facade and tiled driveway overview',
          createdAt: '2026-12-10T11:32:00.000Z',
        },
      ],
      createdAt: '2026-12-10T11:45:00.000Z',
    });

    this.invoices.push(
      {
        id: 1,
        invoiceNumber: 'INV-2026-0001',
        customerId: 2,
        customerName: 'Ananya Baruah',
        bookingId: 1,
        subscriptionId: null,
        description: 'Property Inspection — Milan Nagar Ancestral Home (GS-2026-101)',
        subtotal: 899,
        taxAmount: 0,
        totalAmount: 899,
        status: 'Paid',
        dueDate: '2026-12-12',
        paidAt: '2026-12-10T16:00:00.000Z',
        createdAt: '2026-12-10T11:50:00.000Z',
        payments: [
          {
            id: 1,
            invoiceId: 1,
            customerId: 2,
            amount: 899,
            method: 'upi_manual',
            utrOrReference: 'UPI434510293847',
            verificationStatus: 'Verified',
            verifiedByName: 'GharSathi Operations',
            verifiedAt: '2026-12-10T16:00:00.000Z',
            notes: 'Verified via bank statement.',
            createdAt: '2026-12-10T14:20:00.000Z',
          },
        ],
      },
      {
        id: 2,
        invoiceNumber: 'INV-2026-0002',
        customerId: 2,
        customerName: 'Ananya Baruah',
        bookingId: null,
        subscriptionId: 1,
        description: 'Property Watch Subscription — December 2026',
        subtotal: 699,
        taxAmount: 0,
        totalAmount: 699,
        status: 'Verification Pending',
        dueDate: '2026-12-20',
        paidAt: null,
        createdAt: '2026-12-01T09:00:00.000Z',
        payments: [
          {
            id: 2,
            invoiceId: 2,
            customerId: 2,
            amount: 699,
            method: 'upi_manual',
            utrOrReference: 'UPI435099887766',
            verificationStatus: 'Pending Verification',
            verifiedByName: null,
            verifiedAt: null,
            notes: 'Submitted by customer',
            createdAt: '2026-12-18T08:15:00.000Z',
          },
        ],
      }
    );

    this.commissions.push({
      id: 1,
      partnerId: 4,
      partnerName: 'Bikash Chetia',
      bookingId: 1,
      bookingCode: 'GS-2026-101',
      serviceName: 'Property Inspection',
      grossAmount: 899,
      commissionRate: 18,
      platformFee: 162,
      partnerPayout: 737,
      payoutStatus: 'Paid',
      paidAt: '2026-12-12T10:00:00.000Z',
      createdAt: '2026-12-10T11:45:00.000Z',
    });

    this.notifications.push(
      {
        id: 1,
        userId: 2,
        title: 'Inspection Report Ready',
        message: 'Bikash Chetia submitted your Property Inspection report for Milan Nagar Ancestral Home.',
        isRead: false,
        createdAt: '2026-12-10T11:46:00.000Z',
      },
      {
        id: 2,
        userId: 2,
        title: 'Payment Verified',
        message: 'Invoice INV-2026-0001 (₹899) has been marked Paid.',
        isRead: true,
        createdAt: '2026-12-10T16:01:00.000Z',
      },
      {
        id: 3,
        userId: 4,
        title: 'New Job Assigned',
        message: 'Booking GS-2026-102 (AC Servicing at Chowkidinghee) has been assigned to you.',
        isRead: false,
        createdAt: '2026-12-17T09:00:00.000Z',
      }
    );

    this.complaints.push({
      id: 1,
      customerId: 3,
      customerName: 'Rohan Saikia',
      bookingId: 2,
      bookingCode: 'GS-2026-102',
      subject: 'Request evening call before arrival',
      description: 'Please have the assigned technician call 30 minutes prior so the tenant can unlock the balcony gate.',
      status: 'Open',
      adminResponse: '',
      resolvedAt: null,
      createdAt: '2026-12-17T14:25:00.000Z',
    });

    this.logs.push({
      id: 1,
      adminId: 1,
      adminName: 'System Seed',
      action: 'DEMO_DATA_INITIALIZED',
      entityType: 'system',
      entityId: null,
      details: 'Preview sample data loaded because MySQL environment variables are not configured.',
      createdAt: now,
    });
  }

  toSafeUser(u: InternalUser): SafeUser {
    const { passwordHash: _ignored, ...safe } = u;
    return safe;
  }

  hasAdmin(): boolean {
    return this.users.some((u) => u.role === 'admin');
  }

  async createSession(userId: number, ttlMs: number): Promise<string> {
    const id = crypto.randomBytes(32).toString('hex');
    this.sessions.set(id, { id, userId, expiresAt: Date.now() + ttlMs });
    return id;
  }

  async getSessionUser(sessionId: string): Promise<SafeUser | null> {
    const s = this.sessions.get(sessionId);
    if (!s || s.expiresAt < Date.now()) {
      if (s) this.sessions.delete(sessionId);
      return null;
    }
    const u = this.users.find((x) => x.id === s.userId && x.isActive);
    return u ? this.toSafeUser(u) : null;
  }

  async deleteSession(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  async findUserByEmail(email: string): Promise<InternalUser | null> {
    const norm = email.trim().toLowerCase();
    return this.users.find((u) => u.email.toLowerCase() === norm) || null;
  }

  async getUserById(id: number): Promise<SafeUser | null> {
    const u = this.users.find((x) => x.id === id);
    return u ? this.toSafeUser(u) : null;
  }

  async createAdmin(fullName: string, email: string, phone: string, password: string): Promise<SafeUser> {
    if (this.hasAdmin()) {
      throw new Error('Administrator account has already been configured.');
    }
    const id = this.nextId.user++;
    const user: InternalUser = {
      id,
      fullName,
      email: email.trim().toLowerCase(),
      phone,
      role: 'admin',
      isActive: true,
      createdAt: formatDateISO(),
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
    };
    this.users.push(user);
    this.addLog(id, fullName, 'ADMIN_INITIALIZED', 'user', id, 'One-time admin setup completed.');
    return this.toSafeUser(user);
  }

  async registerCustomer(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    city?: string;
    isNriOrOutstation?: boolean;
  }): Promise<SafeUser> {
    const existing = await this.findUserByEmail(input.email);
    if (existing) throw new Error('An account with this email already exists.');
    const id = this.nextId.user++;
    const user: InternalUser = {
      id,
      fullName: input.fullName,
      email: input.email.trim().toLowerCase(),
      phone: input.phone,
      role: 'customer',
      isActive: true,
      createdAt: formatDateISO(),
      passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
      customerProfile: {
        addressLine: '',
        city: input.city || 'Dibrugarh',
        state: 'Assam',
        pincode: '',
        alternatePhone: '',
        isNriOrOutstation: Boolean(input.isNriOrOutstation),
        emergencyContact: '',
      },
    };
    this.users.push(user);
    this.pushNotification(
      id,
      'Welcome to GharSathi',
      'Add your first property in Dibrugarh to schedule inspections, watch visits, or home services.'
    );
    return this.toSafeUser(user);
  }

  async registerPartner(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    primarySkill: string;
    experienceYears: number;
    serviceArea: string;
    idProofType: string;
    idProofLast4: string;
    bio: string;
  }): Promise<SafeUser> {
    const existing = await this.findUserByEmail(input.email);
    if (existing) throw new Error('An account with this email already exists.');
    const id = this.nextId.user++;
    const user: InternalUser = {
      id,
      fullName: input.fullName,
      email: input.email.trim().toLowerCase(),
      phone: input.phone,
      role: 'partner',
      isActive: true,
      createdAt: formatDateISO(),
      passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
      partnerProfile: {
        primarySkill: input.primarySkill,
        experienceYears: input.experienceYears,
        serviceArea: input.serviceArea,
        idProofType: input.idProofType,
        idProofLast4: input.idProofLast4,
        approvalStatus: 'pending',
        verifiedAt: null,
        commissionRate: 18,
        bio: input.bio,
      },
    };
    this.users.push(user);
    this.pushNotification(
      id,
      'Application Under Review',
      'Your service partner application is pending verification by the GharSathi Dibrugarh admin team.'
    );
    return this.toSafeUser(user);
  }

  updateProfile(
    userId: number,
    patch: {
      fullName?: string;
      phone?: string;
      addressLine?: string;
      city?: string;
      pincode?: string;
      alternatePhone?: string;
      isNriOrOutstation?: boolean;
      emergencyContact?: string;
      primarySkill?: string;
      experienceYears?: number;
      serviceArea?: string;
      bio?: string;
    }
  ): SafeUser | null {
    const u = this.users.find((x) => x.id === userId);
    if (!u) return null;
    if (patch.fullName) u.fullName = patch.fullName;
    if (patch.phone) u.phone = patch.phone;
    if (u.role === 'customer' && u.customerProfile) {
      if (patch.addressLine !== undefined) u.customerProfile.addressLine = patch.addressLine;
      if (patch.city !== undefined) u.customerProfile.city = patch.city;
      if (patch.pincode !== undefined) u.customerProfile.pincode = patch.pincode;
      if (patch.alternatePhone !== undefined) u.customerProfile.alternatePhone = patch.alternatePhone;
      if (patch.isNriOrOutstation !== undefined) u.customerProfile.isNriOrOutstation = patch.isNriOrOutstation;
      if (patch.emergencyContact !== undefined) u.customerProfile.emergencyContact = patch.emergencyContact;
    }
    if (u.role === 'partner' && u.partnerProfile) {
      if (patch.primarySkill !== undefined) u.partnerProfile.primarySkill = patch.primarySkill;
      if (patch.experienceYears !== undefined) u.partnerProfile.experienceYears = patch.experienceYears;
      if (patch.serviceArea !== undefined) u.partnerProfile.serviceArea = patch.serviceArea;
      if (patch.bio !== undefined) u.partnerProfile.bio = patch.bio;
    }
    return this.toSafeUser(u);
  }

  listUsersByRole(role: UserRole): SafeUser[] {
    return this.users.filter((u) => u.role === role).map((u) => this.toSafeUser(u));
  }

  updatePartnerApproval(
    admin: SafeUser,
    partnerId: number,
    status: PartnerApprovalStatus,
    commissionRate?: number
  ): SafeUser | null {
    const u = this.users.find((x) => x.id === partnerId && x.role === 'partner');
    if (!u || !u.partnerProfile) return null;
    u.partnerProfile.approvalStatus = status;
    if (status === 'approved') {
      u.partnerProfile.verifiedAt = formatDateISO();
    }
    if (typeof commissionRate === 'number' && commissionRate >= 0 && commissionRate <= 50) {
      u.partnerProfile.commissionRate = commissionRate;
    }
    this.pushNotification(
      partnerId,
      `Account ${status.charAt(0).toUpperCase() + status.slice(1)}`,
      status === 'approved'
        ? 'Your GharSathi partner profile is now verified. You can accept assigned jobs in Dibrugarh.'
        : `Your partner verification status was updated to ${status}.`
    );
    this.addLog(
      admin.id,
      admin.fullName,
      'PARTNER_STATUS_UPDATED',
      'partner',
      partnerId,
      `${u.fullName} set to ${status}${commissionRate !== undefined ? ` (commission ${commissionRate}%)` : ''}`
    );
    return this.toSafeUser(u);
  }

  addNotification(userId: number, title: string, message: string) {
    this.pushNotification(userId, title, message);
  }

  private pushNotification(userId: number, title: string, message: string) {
    this.notifications.unshift({
      id: this.nextId.notification++,
      userId,
      title,
      message,
      isRead: false,
      createdAt: formatDateISO(),
    });
  }

  addLog(
    adminId: number,
    adminName: string,
    action: string,
    entityType: string,
    entityId: number | null,
    details: string
  ) {
    this.logs.unshift({
      id: this.nextId.log++,
      adminId,
      adminName,
      action,
      entityType,
      entityId,
      details,
      createdAt: formatDateISO(),
    });
  }

  createProperty(customer: SafeUser, input: Omit<PropertyRecord, 'id' | 'customerId' | 'customerName' | 'createdAt'>): PropertyRecord {
    const rec: PropertyRecord = {
      id: this.nextId.property++,
      customerId: customer.id,
      customerName: customer.fullName,
      ...input,
      createdAt: formatDateISO(),
    };
    this.properties.unshift(rec);
    return rec;
  }

  updateProperty(
    customer: SafeUser,
    propertyId: number,
    patch: Partial<Omit<PropertyRecord, 'id' | 'customerId' | 'customerName' | 'createdAt'>>
  ): PropertyRecord | null {
    const idx = this.properties.findIndex((p) => p.id === propertyId && p.customerId === customer.id);
    if (idx === -1) return null;
    this.properties[idx] = { ...this.properties[idx], ...patch };
    return this.properties[idx];
  }

  deleteProperty(customer: SafeUser, propertyId: number): boolean {
    const idx = this.properties.findIndex((p) => p.id === propertyId && p.customerId === customer.id);
    if (idx === -1) return false;
    const hasBooking = this.bookings.some((b) => b.propertyId === propertyId);
    if (hasBooking) {
      throw new Error('Cannot delete a property that has existing bookings.');
    }
    this.properties.splice(idx, 1);
    return true;
  }

  createBooking(
    customer: SafeUser,
    input: {
      propertyId: number;
      serviceId: number;
      preferredDate: string;
      preferredSlot: string;
      customerNotes: string;
    }
  ): BookingRecord {
    const property = this.properties.find((p) => p.id === input.propertyId && p.customerId === customer.id);
    if (!property) throw new Error('Selected property not found.');
    const service = this.services.find((s) => s.id === input.serviceId && s.isActive);
    if (!service) throw new Error('Selected service is unavailable.');

    const id = this.nextId.booking++;
    const code = `GS-2026-${100 + id}`;
    const now = formatDateISO();
    const booking: BookingRecord = {
      id,
      bookingCode: code,
      customerId: customer.id,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      propertyId: property.id,
      propertyLabel: property.label,
      propertyAddress: property.addressLine,
      propertyLocality: property.locality,
      serviceId: service.id,
      serviceName: service.name,
      serviceCategory: service.category,
      assignedPartnerId: null,
      assignedPartnerName: null,
      preferredDate: input.preferredDate,
      preferredSlot: input.preferredSlot,
      status: 'Pending',
      quotedAmount: service.basePrice,
      customerNotes: input.customerNotes,
      completionNotes: '',
      beforePhotoUrl: null,
      afterPhotoUrl: null,
      createdAt: now,
      updatedAt: now,
      history: [
        {
          id: this.nextId.history++,
          bookingId: id,
          fromStatus: null,
          toStatus: 'Pending',
          changedByName: customer.fullName,
          changedByRole: customer.role,
          note: 'Booking submitted by customer',
          changedAt: now,
        },
      ],
      review: null,
    };
    this.bookings.unshift(booking);

    // Auto-create unpaid invoice for transparent tracking
    const invId = this.nextId.invoice++;
    this.invoices.unshift({
      id: invId,
      invoiceNumber: `INV-2026-${String(invId).padStart(4, '0')}`,
      customerId: customer.id,
      customerName: customer.fullName,
      bookingId: id,
      subscriptionId: null,
      description: `${service.name} — ${property.label} (${code})`,
      subtotal: service.basePrice,
      taxAmount: 0,
      totalAmount: service.basePrice,
      status: 'Unpaid',
      dueDate: input.preferredDate,
      paidAt: null,
      createdAt: now,
      payments: [],
    });

    this.pushNotification(
      customer.id,
      `Booking ${code} Received`,
      `Your ${service.name} request for ${property.label} is pending confirmation.`
    );
    return booking;
  }

  assignPartner(admin: SafeUser, bookingId: number, partnerId: number, note?: string): BookingRecord {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new Error('Booking not found.');
    const partner = this.users.find(
      (u) => u.id === partnerId && u.role === 'partner' && u.partnerProfile?.approvalStatus === 'approved'
    );
    if (!partner) throw new Error('Only approved service partners can be assigned.');

    const prev = booking.status;
    booking.assignedPartnerId = partner.id;
    booking.assignedPartnerName = partner.fullName;
    booking.status = 'Partner Assigned';
    booking.updatedAt = formatDateISO();
    booking.history.push({
      id: this.nextId.history++,
      bookingId: booking.id,
      fromStatus: prev,
      toStatus: 'Partner Assigned',
      changedByName: admin.fullName,
      changedByRole: admin.role,
      note: note || `Assigned to ${partner.fullName}`,
      changedAt: booking.updatedAt,
    });

    this.pushNotification(
      partner.id,
      `New Job Assigned: ${booking.bookingCode}`,
      `${booking.serviceName} at ${booking.propertyLabel} (${booking.propertyLocality}) on ${booking.preferredDate}.`
    );
    this.pushNotification(
      booking.customerId,
      `Partner Assigned for ${booking.bookingCode}`,
      `${partner.fullName} has been assigned to your ${booking.serviceName} visit.`
    );
    this.addLog(
      admin.id,
      admin.fullName,
      'BOOKING_ASSIGNED',
      'booking',
      booking.id,
      `${booking.bookingCode} assigned to ${partner.fullName}`
    );
    return booking;
  }

  updateBookingStatus(
    actor: SafeUser,
    bookingId: number,
    nextStatus: BookingStatus,
    note?: string,
    extra?: { completionNotes?: string; beforePhotoUrl?: string | null; afterPhotoUrl?: string | null }
  ): BookingRecord {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new Error('Booking not found.');

    if (actor.role === 'customer') {
      if (booking.customerId !== actor.id) throw new Error('Forbidden');
      if (nextStatus !== 'Cancelled' || booking.status === 'Completed') {
        throw new Error('Customers may only cancel open bookings.');
      }
    }
    if (actor.role === 'partner') {
      if (booking.assignedPartnerId !== actor.id) throw new Error('Forbidden');
      if (actor.partnerProfile?.approvalStatus !== 'approved') {
        throw new Error('Partner account must be approved first.');
      }
    }

    const prev = booking.status;
    booking.status = nextStatus;
    booking.updatedAt = formatDateISO();
    if (extra?.completionNotes !== undefined) booking.completionNotes = extra.completionNotes;
    if (extra?.beforePhotoUrl) booking.beforePhotoUrl = extra.beforePhotoUrl;
    if (extra?.afterPhotoUrl) booking.afterPhotoUrl = extra.afterPhotoUrl;

    booking.history.push({
      id: this.nextId.history++,
      bookingId: booking.id,
      fromStatus: prev,
      toStatus: nextStatus,
      changedByName: actor.fullName,
      changedByRole: actor.role,
      note: note || `Status changed to ${nextStatus}`,
      changedAt: booking.updatedAt,
    });

    // Generate partner commission record upon completion
    if (nextStatus === 'Completed' && booking.assignedPartnerId) {
      const exists = this.commissions.some((c) => c.bookingId === booking.id);
      if (!exists) {
        const partner = this.users.find((u) => u.id === booking.assignedPartnerId);
        const rate = partner?.partnerProfile?.commissionRate ?? 18;
        const platformFee = Math.round((booking.quotedAmount * rate) / 100);
        const payout = booking.quotedAmount - platformFee;
        this.commissions.unshift({
          id: this.nextId.commission++,
          partnerId: booking.assignedPartnerId,
          partnerName: booking.assignedPartnerName || 'Partner',
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          serviceName: booking.serviceName,
          grossAmount: booking.quotedAmount,
          commissionRate: rate,
          platformFee,
          partnerPayout: payout,
          payoutStatus: 'Pending',
          paidAt: null,
          createdAt: booking.updatedAt,
        });
      }
    }

    this.pushNotification(
      booking.customerId,
      `Booking ${booking.bookingCode}: ${nextStatus}`,
      note || `Your ${booking.serviceName} request is now ${nextStatus}.`
    );

    if (actor.role === 'admin') {
      this.addLog(actor.id, actor.fullName, 'BOOKING_STATUS_CHANGED', 'booking', booking.id, `${booking.bookingCode}: ${prev} → ${nextStatus}`);
    }

    return booking;
  }

  rejectPartnerJob(partner: SafeUser, bookingId: number, reason: string): BookingRecord {
    const booking = this.bookings.find((b) => b.id === bookingId && b.assignedPartnerId === partner.id);
    if (!booking) throw new Error('Assigned booking not found.');
    const prev = booking.status;
    booking.assignedPartnerId = null;
    booking.assignedPartnerName = null;
    booking.status = 'Confirmed';
    booking.updatedAt = formatDateISO();
    booking.history.push({
      id: this.nextId.history++,
      bookingId: booking.id,
      fromStatus: prev,
      toStatus: 'Confirmed',
      changedByName: partner.fullName,
      changedByRole: 'partner',
      note: `Declined by partner: ${reason || 'Unavailable'}`,
      changedAt: booking.updatedAt,
    });
    return booking;
  }

  createSubscription(
    customer: SafeUser,
    input: { propertyId: number; planId: number; paymentMethod: PaymentMethod; paymentReference: string }
  ): SubscriptionRecord {
    const prop = this.properties.find((p) => p.id === input.propertyId && p.customerId === customer.id);
    if (!prop) throw new Error('Property not found.');
    const plan = this.plans.find((p) => p.id === input.planId && p.isActive);
    if (!plan) throw new Error('Plan not found.');
    const id = this.nextId.subscription++;
    const start = formatDateOnly();
    const nextDueDateObj = new Date();
    nextDueDateObj.setMonth(nextDueDateObj.getMonth() + 1);
    const sub: SubscriptionRecord = {
      id,
      customerId: customer.id,
      customerName: customer.fullName,
      propertyId: prop.id,
      propertyLabel: prop.label,
      planId: plan.id,
      planName: plan.name,
      monthlyFee: plan.defaultMonthlyPrice,
      billingCycleStart: start,
      nextDueDate: formatDateOnly(nextDueDateObj),
      status: 'Pending Payment',
      paymentMethod: input.paymentMethod,
      paymentReference: input.paymentReference,
      createdAt: formatDateISO(),
    };
    this.subscriptions.unshift(sub);

    const invId = this.nextId.invoice++;
    const invoice: InvoiceRecord = {
      id: invId,
      invoiceNumber: `INV-2026-${String(invId).padStart(4, '0')}`,
      customerId: customer.id,
      customerName: customer.fullName,
      bookingId: null,
      subscriptionId: id,
      description: `${plan.name} Monthly Plan — ${prop.label}`,
      subtotal: plan.defaultMonthlyPrice,
      taxAmount: 0,
      totalAmount: plan.defaultMonthlyPrice,
      status: input.paymentReference ? 'Verification Pending' : 'Unpaid',
      dueDate: start,
      paidAt: null,
      createdAt: formatDateISO(),
      payments: [],
    };
    if (input.paymentReference) {
      invoice.payments.push({
        id: this.nextId.payment++,
        invoiceId: invId,
        customerId: customer.id,
        amount: plan.defaultMonthlyPrice,
        method: input.paymentMethod,
        utrOrReference: input.paymentReference,
        verificationStatus: 'Pending Verification',
        verifiedByName: null,
        verifiedAt: null,
        notes: 'Submitted during subscription checkout',
        createdAt: formatDateISO(),
      });
    }
    this.invoices.unshift(invoice);
    this.pushNotification(
      customer.id,
      `${plan.name} Requested`,
      `Your subscription for ${prop.label} will activate once payment is verified by GharSathi.`
    );
    return sub;
  }

  submitPayment(
    customer: SafeUser,
    invoiceId: number,
    method: PaymentMethod,
    utrOrReference: string,
    notes: string
  ): InvoiceRecord {
    const inv = this.invoices.find((i) => i.id === invoiceId && i.customerId === customer.id);
    if (!inv) throw new Error('Invoice not found.');
    if (inv.status === 'Paid') throw new Error('Invoice is already paid.');
    inv.payments.push({
      id: this.nextId.payment++,
      invoiceId: inv.id,
      customerId: customer.id,
      amount: inv.totalAmount,
      method,
      utrOrReference,
      verificationStatus: 'Pending Verification',
      verifiedByName: null,
      verifiedAt: null,
      notes,
      createdAt: formatDateISO(),
    });
    inv.status = 'Verification Pending';
    this.pushNotification(
      customer.id,
      `Payment Submitted (${inv.invoiceNumber})`,
      `Your ${method === 'upi_manual' ? 'UPI reference' : 'cash request'} is pending admin verification.`
    );
    return inv;
  }

  verifyPayment(admin: SafeUser, invoiceId: number, paymentId: number, approve: boolean, notes: string): InvoiceRecord {
    const inv = this.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Invoice not found.');
    const pay = inv.payments.find((p) => p.id === paymentId);
    if (!pay) throw new Error('Payment record not found.');
    pay.verificationStatus = approve ? 'Verified' : 'Rejected';
    pay.verifiedByName = admin.fullName;
    pay.verifiedAt = formatDateISO();
    if (notes) pay.notes = notes;
    if (approve) {
      inv.status = 'Paid';
      inv.paidAt = pay.verifiedAt;
      if (inv.subscriptionId) {
        const sub = this.subscriptions.find((s) => s.id === inv.subscriptionId);
        if (sub) sub.status = 'Active';
      }
      this.pushNotification(
        inv.customerId,
        `Payment Verified: ${inv.invoiceNumber}`,
        `₹${inv.totalAmount} received and verified. Thank you for choosing GharSathi.`
      );
    } else {
      inv.status = 'Unpaid';
      this.pushNotification(
        inv.customerId,
        `Payment Rejected: ${inv.invoiceNumber}`,
        notes || 'Please re-check your UPI reference or contact WhatsApp support.'
      );
    }
    this.addLog(
      admin.id,
      admin.fullName,
      approve ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED',
      'invoice',
      inv.id,
      `${inv.invoiceNumber} — ₹${inv.totalAmount}`
    );
    return inv;
  }

  createInspectionReport(
    actor: SafeUser,
    input: {
      bookingId: number | null;
      propertyId: number;
      inspectionDate: string;
      overallCondition: InspectionCondition;
      doorsWindowsStatus: string;
      electricalIssues: string;
      plumbingIssues: string;
      waterLeakageStatus: string;
      cleanlinessStatus: string;
      generalObservations: string;
      inspectorNotes: string;
      photos: { photoUrl: string; caption: string }[];
    }
  ): InspectionReportRecord {
    const property = this.properties.find((p) => p.id === input.propertyId);
    if (!property) throw new Error('Property not found.');
    if (actor.role === 'partner') {
      const assigned = input.bookingId
        ? this.bookings.some((b) => b.id === input.bookingId && b.propertyId === property.id && b.assignedPartnerId === actor.id)
        : this.bookings.some((b) => b.propertyId === property.id && b.assignedPartnerId === actor.id);
      if (!assigned) {
        throw new Error('Forbidden');
      }
    }
    const id = this.nextId.inspection++;
    const now = formatDateISO();
    const report: InspectionReportRecord = {
      id,
      bookingId: input.bookingId,
      propertyId: property.id,
      propertyLabel: property.label,
      propertyLocality: property.locality,
      customerId: property.customerId,
      customerName: property.customerName || 'Customer',
      inspectorId: actor.id,
      inspectorName: actor.fullName,
      inspectionDate: input.inspectionDate,
      overallCondition: input.overallCondition,
      doorsWindowsStatus: input.doorsWindowsStatus,
      electricalIssues: input.electricalIssues,
      plumbingIssues: input.plumbingIssues,
      waterLeakageStatus: input.waterLeakageStatus,
      cleanlinessStatus: input.cleanlinessStatus,
      generalObservations: input.generalObservations,
      inspectorNotes: input.inspectorNotes,
      photos: input.photos.map((p) => ({
        id: this.nextId.photo++,
        reportId: id,
        photoUrl: p.photoUrl,
        caption: p.caption,
        createdAt: now,
      })),
      createdAt: now,
    };
    this.inspections.unshift(report);
    this.pushNotification(
      property.customerId,
      'New Inspection Report Available',
      `${actor.fullName} uploaded a ${input.overallCondition.toLowerCase()} condition report for ${property.label}.`
    );
    if (actor.role === 'admin') {
      this.addLog(actor.id, actor.fullName, 'INSPECTION_CREATED', 'inspection_report', id, `${property.label} (${input.overallCondition})`);
    }
    return report;
  }

  upsertService(admin: SafeUser, id: number | null, data: Omit<ServiceRecord, 'id'>): ServiceRecord {
    if (id) {
      const idx = this.services.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error('Service not found.');
      this.services[idx] = { ...this.services[idx], ...data, id };
      this.addLog(admin.id, admin.fullName, 'SERVICE_UPDATED', 'service', id, `${data.name} (₹${data.basePrice})`);
      return this.services[idx];
    }
    const newId = this.nextId.service++;
    const rec: ServiceRecord = { id: newId, ...data };
    this.services.push(rec);
    this.addLog(admin.id, admin.fullName, 'SERVICE_CREATED', 'service', newId, `${data.name} (₹${data.basePrice})`);
    return rec;
  }

  disableService(admin: SafeUser, id: number): boolean {
    const svc = this.services.find((s) => s.id === id);
    if (!svc) return false;
    svc.isActive = false;
    this.addLog(admin.id, admin.fullName, 'SERVICE_DISABLED', 'service', id, `Disabled ${svc.name}`);
    return true;
  }

  updatePlan(admin: SafeUser, id: number, data: Partial<SubscriptionPlanRecord>): SubscriptionPlanRecord {
    const plan = this.plans.find((p) => p.id === id);
    if (!plan) throw new Error('Plan not found.');
    if (data.name !== undefined) plan.name = data.name;
    if (data.tagline !== undefined) plan.tagline = data.tagline;
    if (data.priceMin !== undefined) plan.priceMin = data.priceMin;
    if (data.priceMax !== undefined) plan.priceMax = data.priceMax;
    if (data.defaultMonthlyPrice !== undefined) plan.defaultMonthlyPrice = data.defaultMonthlyPrice;
    if (data.features !== undefined) plan.features = data.features;
    if (data.isActive !== undefined) plan.isActive = data.isActive;
    this.addLog(admin.id, admin.fullName, 'PLAN_UPDATED', 'subscription_plan', id, `${plan.name} set to ₹${plan.defaultMonthlyPrice}/mo`);
    return plan;
  }

  updateSubscriptionStatus(admin: SafeUser, id: number, status: SubscriptionStatus): SubscriptionRecord {
    const sub = this.subscriptions.find((s) => s.id === id);
    if (!sub) throw new Error('Subscription not found.');
    sub.status = status;
    this.pushNotification(sub.customerId, `Subscription ${status}`, `${sub.planName} for ${sub.propertyLabel} is now ${status}.`);
    this.addLog(admin.id, admin.fullName, 'SUBSCRIPTION_UPDATED', 'subscription', id, `${sub.planName} → ${status}`);
    return sub;
  }

  markCommissionPaid(admin: SafeUser, id: number): PartnerCommissionRecord {
    const comm = this.commissions.find((c) => c.id === id);
    if (!comm) throw new Error('Commission record not found.');
    comm.payoutStatus = 'Paid';
    comm.paidAt = formatDateISO();
    this.pushNotification(comm.partnerId, 'Payout Released', `₹${comm.partnerPayout} for ${comm.bookingCode} has been marked Paid.`);
    this.addLog(admin.id, admin.fullName, 'COMMISSION_PAID', 'partner_commission', id, `${comm.partnerName} ₹${comm.partnerPayout}`);
    return comm;
  }

  createComplaint(customer: SafeUser, input: { bookingId: number | null; subject: string; description: string }): ComplaintRecord {
    const booking = input.bookingId ? this.bookings.find((b) => b.id === input.bookingId && b.customerId === customer.id) : null;
    const rec: ComplaintRecord = {
      id: this.nextId.complaint++,
      customerId: customer.id,
      customerName: customer.fullName,
      bookingId: booking ? booking.id : null,
      bookingCode: booking ? booking.bookingCode : null,
      subject: input.subject,
      description: input.description,
      status: 'Open',
      adminResponse: '',
      resolvedAt: null,
      createdAt: formatDateISO(),
    };
    this.complaints.unshift(rec);
    return rec;
  }

  resolveComplaint(admin: SafeUser, id: number, status: ComplaintStatus, adminResponse: string): ComplaintRecord {
    const comp = this.complaints.find((c) => c.id === id);
    if (!comp) throw new Error('Complaint not found.');
    comp.status = status;
    comp.adminResponse = adminResponse;
    if (status === 'Resolved' || status === 'Closed') comp.resolvedAt = formatDateISO();
    this.pushNotification(comp.customerId, `Ticket ${status}: ${comp.subject}`, adminResponse || `Your support request is now ${status}.`);
    this.addLog(admin.id, admin.fullName, 'COMPLAINT_UPDATED', 'complaint', id, `${comp.subject} → ${status}`);
    return comp;
  }

  getOverviewStats(): AdminOverviewStats {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const monthlyRevenue = this.invoices
      .filter((i) => i.status === 'Paid' && (i.paidAt || i.createdAt).startsWith(currentMonth))
      .reduce((acc, i) => acc + i.totalAmount, 0);
    return {
      totalCustomers: this.users.filter((u) => u.role === 'customer').length,
      totalProperties: this.properties.length,
      totalBookings: this.bookings.length,
      pendingBookings: this.bookings.filter((b) => b.status === 'Pending' || b.status === 'Confirmed').length,
      activeSubscriptions: this.subscriptions.filter((s) => s.status === 'Active').length,
      monthlyRevenue,
      pendingPartnerApprovals: this.users.filter((u) => u.role === 'partner' && u.partnerProfile?.approvalStatus === 'pending').length,
      openComplaints: this.complaints.filter((c) => c.status === 'Open' || c.status === 'In Review').length,
      pendingPayments: this.invoices.filter((i) => i.status === 'Verification Pending').length,
    };
  }
}
