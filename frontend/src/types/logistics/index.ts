/** Wire types of the HexaTrace API (dates arrive as ISO strings). */

export const SHIPMENT_STATUSES = [
  'CREATED',
  'PICKUP_PENDING',
  'PICKED_UP',
  'AT_ORIGIN_HUB',
  'IN_TRANSIT',
  'AT_DESTINATION_HUB',
  'ASSIGNED_TO_COURIER',
  'OUT_FOR_DELIVERY',
  'DELIVERY_ATTEMPTED',
  'DELIVERY_FAILED',
  'DELIVERED',
  'RETURN_IN_PROGRESS',
  'RETURNED_TO_SENDER',
  'CANCELLED',
  'ON_HOLD',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export type TourStatus = 'PLANNED' | 'READY' | 'IN_PROGRESS' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
export type TourStopStatus = 'PENDING' | 'DELIVERED' | 'FAILED' | 'REMOVED';
export type DeliveryOutcome = 'DELIVERED' | 'ATTEMPTED' | 'FAILED';
export type ProofPolicy =
  'NONE' | 'SIGNATURE' | 'PHOTO' | 'SIGNATURE_OR_PHOTO' | 'SIGNATURE_AND_PHOTO';
export type ScanContext =
  'IDENTIFY' | 'PICKUP' | 'HUB_ARRIVAL' | 'HUB_DEPARTURE' | 'LOAD' | 'DELIVERY' | 'RETURN';
export type ScanResult = 'ACCEPTED' | 'ALREADY_PROCESSED' | 'PROOF_REQUIRED' | 'IDENTIFIED';

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export interface OrganizationSettings {
  proofPolicy: ProofPolicy;
  requireRecipientName: boolean;
  notifications: { email: boolean; sms: boolean };
  locationRetentionDays: number;
  trackingPrefix: string;
  publicBooking: PublicBookingSettings;
  /** Public live map needs the postal code / phone check first. */
  liveTrackingRequiresCode: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  countryCode: string;
  timezone: string;
  defaultLocale: string;
  defaultCurrency: string;
  settings: OrganizationSettings;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
}

export interface PlatformOrganization extends Omit<Organization, 'settings'> {
  _count: { users: number; shipments: number };
}

export interface PlatformOrganizationDetail extends Organization {
  stats: {
    users: number;
    couriers: number;
    activeTours: number;
    shipmentsByStatus: Partial<Record<ShipmentStatus, number>>;
  };
  owners: { id: string; email: string; isActive: boolean; lastLoginAt: string | null }[];
}

export interface Member {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  isActive: boolean;
  pendingFirstLogin: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: string[];
  rank: number;
  courierProfileId: string | null;
}

export interface Agency {
  id: string;
  name: string;
  code: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string;
  postalCode: string | null;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  email: string | null;
  isActive: boolean;
}

export interface Customer {
  id: string;
  name: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  city: string | null;
  postalCode: string | null;
  countryCode: string;
  reference: string | null;
  isActive: boolean;
}

export interface Recipient {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  postalCode: string | null;
  countryCode: string;
  instructions: string | null;
  _count?: { shipments: number };
}

export interface AgencyRef {
  id: string;
  code: string;
  name: string;
}

export interface ShipmentListItem {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  bookingSource?: 'BACKOFFICE' | 'ONLINE';
  serviceLevel?: ServiceLevel;
  externalReference: string | null;
  createdAt: string;
  estimatedDeliveryAt: string | null;
  deliveredAt: string | null;
  recipient: { name: string; city: string; countryCode: string };
  assignedCourier: { id: string; displayName: string } | null;
  originAgency: AgencyRef | null;
  destinationAgency: AgencyRef | null;
}

export interface ShipmentEvent {
  id: string;
  type: string;
  fromStatus: ShipmentStatus | null;
  toStatus: ShipmentStatus | null;
  description: string | null;
  reason: string | null;
  city: string | null;
  occurredAt: string;
  recordedAt: string;
  source: string;
  isPublic: boolean;
  actorName?: string | null;
  metadata: Record<string, unknown> | null;
}

export interface ProofSummary {
  id: string;
  outcome: DeliveryOutcome;
  recipientName: string | null;
  occurredAt: string;
  recordedAt: string;
  hasSignature: boolean;
  hasPhoto: boolean;
}

/** An agency with what is needed to put it on a map. */
export interface AgencyPlace extends AgencyRef {
  addressLine1: string | null;
  postalCode: string | null;
  city: string;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
}

export interface ShipmentDetail extends ShipmentListItem {
  originAgency: AgencyPlace | null;
  destinationAgency: AgencyPlace | null;
  version: number;
  quotedPriceMinor: number | null;
  currency: string | null;
  pickupRequested: boolean;
  pickupAddress: {
    addressLine1: string;
    addressLine2?: string;
    city: string;
    postalCode?: string;
    countryCode: string;
    phone: string;
    instructions?: string;
  } | null;
  description: string | null;
  weightGrams: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  deliveryInstructions: string | null;
  failedAttempts: number;
  pickedUpAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  recipient: Partial<Recipient> & {
    name: string;
    city: string;
    countryCode: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  customer: Customer | null;
  currentTour: { id: string; code: string; status: TourStatus } | null;
  events: ShipmentEvent[];
  proofs: ProofSummary[];
  availableTransitions: ShipmentStatus[];
}

export interface ProofDetail extends ProofSummary {
  comment: string | null;
  reason: string | null;
  latitude: number | null;
  longitude: number | null;
  courierName: string;
  signatureUrl: string | null;
  photoUrl: string | null;
  urlsExpireInSeconds: number;
}

export interface Courier {
  id: string;
  userId: string;
  displayName: string;
  phone: string | null;
  vehicleType: string | null;
  isActive: boolean;
  lastSeenAt: string | null;
  user: {
    email: string;
    isActive: boolean;
    lastLoginAt: string | null;
    mustChangePassword?: boolean;
  };
  agency: AgencyRef | null;
  activeTour?: { id: string; code: string; status: TourStatus } | null;
  openMissions?: number;
}

export interface TourProgress {
  total: number;
  delivered: number;
  failed: number;
  pending: number;
}

export interface TourListItem {
  id: string;
  code: string;
  status: TourStatus;
  plannedDate: string;
  startedAt: string | null;
  endedAt: string | null;
  trackingActive: boolean;
  notes: string | null;
  courier: { id: string; displayName: string; phone?: string | null };
  agency: { id: string; code: string; name?: string } | null;
  progress: TourProgress;
}

export interface TourStop {
  id: string;
  sequence: number;
  status: TourStopStatus;
  completedAt: string | null;
  shipmentId: string;
  shipment: {
    id: string;
    trackingNumber: string;
    status: ShipmentStatus;
    deliveryInstructions?: string | null;
    recipient: {
      name: string;
      city: string;
      addressLine1: string;
      addressLine2?: string | null;
      postalCode: string | null;
      phone?: string | null;
      instructions?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    };
  };
}

export interface TourDetail extends TourListItem {
  stops: TourStop[];
}

export interface Mission {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  description: string | null;
  weightGrams: number | null;
  deliveryInstructions: string | null;
  estimatedDeliveryAt: string | null;
  failedAttempts: number;
  currentTourId: string | null;
  sequence: number | null;
  recipient: {
    name: string;
    phone: string | null;
    addressLine1: string;
    addressLine2: string | null;
    city: string;
    postalCode: string | null;
    countryCode: string;
    instructions: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  events?: {
    id: string;
    toStatus: ShipmentStatus | null;
    occurredAt: string;
    city: string | null;
  }[];
}

export interface CourierMe {
  id: string;
  displayName: string;
  phone: string | null;
  vehicleType: string | null;
  organization: { name: string; countryCode: string; timezone: string };
  proofPolicy: ProofPolicy;
  requireRecipientName: boolean;
}

export interface CourierTour {
  id: string;
  code: string;
  status: TourStatus;
  plannedDate: string;
  startedAt: string | null;
  endedAt: string | null;
  trackingActive: boolean;
  notes: string | null;
  stops: { status: TourStopStatus }[];
}

export interface LiveCourier {
  tour: {
    id: string;
    code: string;
    status: TourStatus;
    trackingActive: boolean;
    startedAt: string | null;
  };
  courier: { id: string; displayName: string; phone: string | null };
  position: {
    latitude: number;
    longitude: number;
    accuracyM: number | null;
    capturedAt: string;
    ageSeconds: number;
    stale: boolean;
  } | null;
  stops: TourProgress;
}

export interface DashboardSummary {
  period: { days: number; from: string; to: string; timezone: string };
  totals: {
    all: number;
    byStatus: Partial<Record<ShipmentStatus, number>>;
    awaitingPickup: number;
    inTransit: number;
    withCouriers: number;
    exceptions: number;
    late: number;
  };
  periodStats: {
    created: number;
    delivered: number;
    failedShipments: number;
    deliveryAttempts: number;
    returned: number;
    successRate: number | null;
    avgPickupToDeliveryHours: number | null;
  };
  live: { toursInProgress: number; activeCouriers: number };
  definitions: Record<string, string>;
}

export interface VolumeSeries {
  timezone: string;
  days: number;
  series: { day: string; created: number; delivered: number }[];
}

export interface Performance {
  days: number;
  couriers: {
    courierId: string;
    name: string;
    delivered: number;
    attempted: number;
    failed: number;
  }[];
  agencies: { agencyId: string; code: string; name: string; delivered: number; failed: number }[];
}

export interface PublicPlace {
  name: string;
  addressLine1: string | null;
  postalCode: string | null;
  city: string;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
}

export interface PublicTracking {
  trackingNumber: string;
  status: ShipmentStatus;
  carrier: string;
  timezone: string;
  origin: PublicPlace | null;
  /** RELAY: the collection point's address; HOME: only the town (privacy). */
  destination:
    | ({ kind: 'RELAY' } & PublicPlace)
    | { kind: 'HOME'; city: string; countryCode: string };
  createdAt: string;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  estimatedDeliveryAt: string | null;
  events: { status: ShipmentStatus; occurredAt: string; city: string | null }[];
}

export interface ScanResponse {
  result: ScanResult;
  shipment: {
    id: string;
    trackingNumber: string;
    status: ShipmentStatus;
    currentTourId: string | null;
  };
}

export interface AuditEntry {
  id: string;
  action: string;
  actorEmail: string | null;
  actorName: string | null;
  tenantName: string | null;
  resource: string | null;
  resourceId: string | null;
  status: 'SUCCESS' | 'FAILURE';
  ipAddress: string | null;
  createdAt: string;
}

export interface NotificationLog {
  id: string;
  channel: 'EMAIL' | 'SMS';
  template: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
  shipment: { id: string; trackingNumber: string } | null;
}

// --- Public site & customer space -------------------------------------------

export type ServiceLevel = 'STANDARD' | 'EXPRESS' | 'RELAY';

export interface Offer {
  carrierId: string;
  carrierName: string;
  service: ServiceLevel;
  price: number;
  currency: string;
  estimatedDays: number;
  chargeableKg: number;
}

/**
 * Platform's indicative, distance-based price, returned only when no partner
 * carrier serves the route. It cannot be booked.
 */
export interface EstimateOffer {
  service: ServiceLevel;
  price: number;
  currency: string;
  estimatedDays: number;
  chargeableKg: number;
}

export interface QuoteResult {
  chargeableKg: number;
  /** Distance between the two countries' capitals, in km. */
  distanceKm: number | null;
  offers: Offer[];
  estimates: EstimateOffer[];
}

export interface PublicPoint {
  id: string;
  carrierId: string;
  carrierName?: string;
  name: string;
  code: string;
  addressLine1: string | null;
  city: string;
  postalCode: string | null;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
}

export interface Carrier {
  id: string;
  name: string;
  servedCountries: string[];
  currency: string;
}

export interface MyShipment {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  serviceLevel: ServiceLevel;
  bookingSource: 'BACKOFFICE' | 'ONLINE';
  quotedPriceMinor: number | null;
  currency: string | null;
  pickupRequested: boolean;
  createdAt: string;
  deliveredAt: string | null;
  estimatedDeliveryAt: string | null;
  weightGrams: number | null;
  description: string | null;
  tenant: { id: string; name: string };
  recipient: {
    name: string;
    city: string;
    countryCode: string;
    addressLine1?: string;
    addressLine2?: string | null;
    postalCode?: string | null;
  };
  originAgency: { name: string; city: string; addressLine1: string | null } | null;
  destinationAgency: { name: string; city: string; addressLine1: string | null } | null;
  events?: { toStatus: ShipmentStatus | null; occurredAt: string; city: string | null }[];
}

export type DeliveryRequestType = 'RESCHEDULE' | 'HOLD_AT_AGENCY' | 'INSTRUCTIONS';
export type RequestStatus = 'PENDING' | 'HANDLED' | 'REJECTED';
export type ContactKind = 'SUPPORT' | 'BUSINESS' | 'CLAIM';

export interface RecipientOptions {
  trackingNumber: string;
  status: ShipmentStatus;
  closed: boolean;
  recipient: { name: string; city: string };
  agencies: {
    id: string;
    name: string;
    city: string;
    addressLine1: string | null;
    postalCode: string | null;
  }[];
  requests: {
    id: string;
    type: DeliveryRequestType;
    requestedDate: string | null;
    instructions: string | null;
    status: RequestStatus;
    createdAt: string;
    agency: { name: string; city: string } | null;
  }[];
}

/** Existing account of a business requester, matched by email or else by phone. */
export interface RequesterAccount {
  userId: string;
  matchedBy: 'EMAIL' | 'PHONE';
  kind: 'INDIVIDUAL' | 'ORGANIZATION_MEMBER' | 'PLATFORM';
  email: string;
  name: string | null;
  phone: string | null;
  roles: string[];
  organizationName: string | null;
  isEmailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  shipmentsCount: number;
}

export interface ContactMessage {
  id: string;
  kind: ContactKind;
  trackingNumber: string | null;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  subject: string;
  message: string;
  status: RequestStatus;
  createdAt: string;
  /** Platform inbox, business requests only. */
  account?: RequesterAccount | null;
}

export interface OrganizationFields {
  name: string;
  slug: string;
  countryCode: string;
  timezone: string;
  defaultLocale: string;
  defaultCurrency: string;
}

export interface ApprovedBusinessRequest {
  organization: Organization;
  owner: {
    userId: string;
    email: string;
    role: string;
    temporaryPassword: string | null;
    converted: boolean;
  };
  emailSent: boolean;
}

export interface Inbox {
  pending: number;
  deliveryRequests: {
    id: string;
    type: DeliveryRequestType;
    requestedDate: string | null;
    instructions: string | null;
    status: RequestStatus;
    createdAt: string;
    shipment: { id: string; trackingNumber: string; status: ShipmentStatus };
    agency: { name: string; city: string } | null;
  }[];
  messages: ContactMessage[];
}

export interface PublicBookingSettings {
  enabled: boolean;
  servedCountries: string[];
  standardDays: number;
  expressDays: number;
  base: number;
  perKg: number;
  expressMultiplier: number;
  relayDiscountPct: number;
  maxWeightKg: number;
}

export interface JourneyPlace {
  city: string;
  latitude: number;
  longitude: number;
}

export interface Journey {
  origin: JourneyPlace | null;
  hub: JourneyPlace | null;
  stage: 'SENDER' | 'ORIGIN' | 'TRANSIT' | 'HUB' | 'COURIER' | 'DONE';
}

/** Exact address (verified recipient), or an area containing it (anyone else). */
export interface LiveDestination {
  latitude: number;
  longitude: number;
  approximate?: boolean;
  radiusM?: number;
  /** Set when the parcel is collected at a counter (exact, public). */
  relay?: { name: string; city: string };
}

export type LiveDelivery =
  | {
      available: false;
      reason: 'NOT_OUT_FOR_DELIVERY' | 'TRACKING_PAUSED' | 'NO_POSITION_YET';
      status: ShipmentStatus;
      destination: LiveDestination | null;
      journey: Journey;
    }
  | {
      available: true;
      status: ShipmentStatus;
      destination: LiveDestination | null;
      journey: Journey;
      position: {
        latitude: number;
        longitude: number;
        accuracyM: number | null;
        capturedAt: string;
        ageSeconds: number;
      };
      motion: 'MOVING' | 'STOPPED' | 'STALE';
      stoppedForSeconds: number | null;
      trail: [number, number][];
      stopsBefore: number | null;
      /** Computed by the server, same rule as the company's dispatch board. */
      arrival: 'AT_DOOR' | 'NEAR' | 'ON_THE_WAY' | null;
      distanceToDestinationM: number | null;
    };

// --- Dispatch board ---

export interface DispatchParcel {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  recipient: {
    name: string;
    addressLine1: string;
    city: string;
    postalCode: string | null;
    latitude: number | null;
    longitude: number | null;
  };
}

export interface DemoDriveStatus {
  running: boolean;
  cruiseKmh: number | null;
  targetShipmentId: string | null;
}

export interface DispatchTour {
  id: string;
  code: string;
  status: TourStatus;
  trackingActive: boolean;
  stops: { sequence: number; status: TourStopStatus; shipment: DispatchParcel }[];
  /** Stops the courier is standing at (GPS, same rule as the recipient's page). */
  arrivedShipmentIds: string[];
  demo: DemoDriveStatus;
}

export interface DispatchCourier {
  id: string;
  displayName: string;
  phone: string | null;
  position: {
    latitude: number;
    longitude: number;
    heading: number | null;
    ageSeconds: number;
    /** Recent path (oldest first, along the roads): the vehicle glides on it. */
    trail: [number, number][];
  } | null;
  tour: DispatchTour | null;
}

export interface DispatchBoard {
  simulatorEnabled: boolean;
  unassigned: (DispatchParcel & { createdAt: string })[];
  couriers: DispatchCourier[];
}

export interface RoadRoute {
  distanceM: number;
  durationS: number;
  path: [number, number][];
}

export interface GeocodedAddress {
  label: string;
  addressLine1: string;
  postalCode: string | null;
  city: string;
  countryCode: string | null;
  latitude: number;
  longitude: number;
}
