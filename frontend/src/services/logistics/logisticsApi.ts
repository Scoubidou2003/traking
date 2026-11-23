import { HttpClient } from '@/core/http/httpClient';
import type { CountryInfo } from '@/lib/logistics/countries';
import type {
  ApprovedBusinessRequest,
  OrganizationFields,
  DemoDriveStatus,
  DispatchBoard,
  GeocodedAddress,
  RoadRoute,
  LiveDelivery,
  Carrier,
  ContactKind,
  ContactMessage,
  DeliveryRequestType,
  Inbox,
  MyShipment,
  QuoteResult,
  PublicPoint,
  RecipientOptions,
  RequestStatus,
  ServiceLevel,
  Agency,
  AuditEntry,
  Courier,
  CourierMe,
  CourierTour,
  Customer,
  DashboardSummary,
  DeliveryOutcome,
  LiveCourier,
  Member,
  Mission,
  NotificationLog,
  Organization,
  OrganizationSettings,
  Paginated,
  Performance,
  PlatformOrganization,
  PlatformOrganizationDetail,
  ProofDetail,
  PublicTracking,
  Recipient,
  ScanContext,
  ScanResponse,
  ShipmentDetail,
  ShipmentEvent,
  ShipmentListItem,
  ShipmentStatus,
  TourDetail,
  TourListItem,
  TourStatus,
  VolumeSeries,
} from '@/types/logistics';

export interface ShipmentFilters {
  page?: number;
  limit?: number;
  status?: ShipmentStatus[];
  agencyId?: string;
  courierId?: string;
  customerId?: string;
  from?: string;
  to?: string;
  search?: string;
}

export interface RecipientInput {
  name: string;
  phone?: string;
  email?: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  postalCode?: string;
  countryCode: string;
  instructions?: string;
  latitude?: number;
  longitude?: number;
}

export interface CreateShipmentInput {
  customerId?: string;
  recipientId?: string;
  recipient?: RecipientInput;
  originAgencyId?: string;
  destinationAgencyId?: string;
  serviceLevel?: ServiceLevel;
  description?: string;
  weightGrams?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  deliveryInstructions?: string;
  estimatedDeliveryAt?: string;
  externalReference?: string;
}

export interface ProofInput {
  outcome: DeliveryOutcome;
  recipientName?: string;
  reason?: string;
  comment?: string;
  idempotencyKey: string;
  occurredAt?: string;
  latitude?: number;
  longitude?: number;
  accuracyM?: number;
  signature?: Blob | null;
  photo?: Blob | null;
}

export interface LocationPoint {
  latitude: number;
  longitude: number;
  accuracyM?: number;
  speedMps?: number;
  heading?: number;
  capturedAt: string;
}

/** Drops empty values so optional filters never reach the query string as "". */
function clean<T extends object>(params: T): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0))
      .map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v])
  );
}

/**
 * One typed client for the logistics API. Components never call axios
 * directly — they go through the React Query hooks in hooks/logistics.
 */
class LogisticsApi extends HttpClient {
  // --- Organization ----------------------------------------------------------
  currentOrganization = () => this.get<Organization>('/organizations/current');
  updateOrganization = (
    body: Partial<
      Pick<Organization, 'name' | 'countryCode' | 'timezone' | 'defaultLocale' | 'defaultCurrency'>
    > & {
      settings?: Partial<OrganizationSettings>;
    }
  ) => this.patch<Organization>('/organizations/current', body);
  members = () => this.get<Member[]>('/organizations/current/members');
  createMember = (body: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    role: string;
  }) =>
    this.post<{ userId: string; email: string; role: string; temporaryPassword: string }>(
      '/organizations/current/members',
      body
    );
  updateMember = (userId: string, body: { role?: string; isActive?: boolean }) =>
    this.patch<Member>(`/organizations/current/members/${userId}`, body);
  resetMemberPassword = (userId: string) =>
    this.post<{ userId: string; temporaryPassword: string }>(
      `/organizations/current/members/${userId}/reset-password`
    );
  notifications = (page = 1) =>
    this.get<Paginated<NotificationLog>>('/notifications', { page, limit: 20 });
  audit = (page = 1) => this.get<Paginated<AuditEntry>>('/admin/audit', { page, limit: 25 });

  // --- Agencies / customers / recipients -------------------------------------
  agencies = (includeInactive = false) =>
    this.get<Agency[]>('/agencies', includeInactive ? { includeInactive: true } : undefined);
  createAgency = (body: Partial<Agency>) => this.post<Agency>('/agencies', body);
  updateAgency = (id: string, body: Partial<Agency>) => this.patch<Agency>(`/agencies/${id}`, body);
  customers = (search = '', page = 1) =>
    this.get<Paginated<Customer>>('/customers', clean({ search, page, limit: 20 }));
  createCustomer = (body: Partial<Customer>) => this.post<Customer>('/customers', body);
  updateCustomer = (id: string, body: Partial<Customer>) =>
    this.patch<Customer>(`/customers/${id}`, body);
  recipients = (search = '', page = 1) =>
    this.get<Paginated<Recipient>>('/recipients', clean({ search, page, limit: 20 }));
  anonymizeRecipient = (id: string) => this.post<void>(`/recipients/${id}/anonymize`);

  // --- Shipments --------------------------------------------------------------
  shipments = (filters: ShipmentFilters) =>
    this.get<Paginated<ShipmentListItem>>('/shipments', clean(filters));
  shipment = (id: string) => this.get<ShipmentDetail>(`/shipments/${id}`);
  shipmentByTracking = (trackingNumber: string) =>
    this.get<ShipmentDetail>(`/shipments/by-tracking/${encodeURIComponent(trackingNumber)}`);
  shipmentEvents = (id: string) => this.get<ShipmentEvent[]>(`/shipments/${id}/events`);
  shipmentQr = (id: string) => this.getText(`/shipments/${id}/qr.svg`);
  exportShipments = (filters: ShipmentFilters) =>
    this.getBlob('/shipments/export.csv', clean(filters));
  createShipment = (body: CreateShipmentInput) => this.post<ShipmentDetail>('/shipments', body);
  updateShipment = (id: string, body: Record<string, unknown>) =>
    this.patch<ShipmentDetail>(`/shipments/${id}`, body);
  transitionShipment = (
    id: string,
    body: { status: ShipmentStatus; reason?: string; agencyId?: string; idempotencyKey?: string }
  ) => this.post<ShipmentDetail>(`/shipments/${id}/transitions`, body);
  assignShipment = (id: string, body: { courierId: string; tourId?: string }) =>
    this.post<ShipmentDetail>(`/shipments/${id}/assign`, body);
  unassignShipment = (id: string, reason?: string) =>
    this.post<ShipmentDetail>(`/shipments/${id}/unassign`, { reason });
  cancelShipment = (id: string, reason: string) =>
    this.post<ShipmentDetail>(`/shipments/${id}/cancel`, { reason });
  correctShipment = (
    id: string,
    body: { reason: string; status?: ShipmentStatus; correctsEventId?: string }
  ) => this.post<ShipmentDetail>(`/shipments/${id}/corrections`, body);
  proofs = (id: string) => this.get<ProofDetail[]>(`/shipments/${id}/proof-of-delivery`);

  // --- Couriers & tours (organization side) -----------------------------------
  couriers = () => this.get<Courier[]>('/couriers');
  courier = (id: string) =>
    this.get<
      Courier & {
        tours: Pick<
          TourListItem,
          'id' | 'code' | 'status' | 'plannedDate' | 'startedAt' | 'endedAt'
        >[];
        stats: { delivered: number; failedOrAttempted: number };
      }
    >(`/couriers/${id}`);
  createCourier = (body: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    vehicleType?: string;
    agencyId?: string;
  }) => this.post<{ courier: Courier; temporaryPassword: string }>('/couriers', body);
  updateCourier = (
    id: string,
    body: Partial<Pick<Courier, 'displayName' | 'phone' | 'vehicleType' | 'isActive'>> & {
      agencyId?: string;
    }
  ) => this.patch<Courier>(`/couriers/${id}`, body);
  tours = (params: { page?: number; status?: TourStatus; courierId?: string; date?: string }) =>
    this.get<Paginated<TourListItem>>('/tours', clean({ limit: 20, ...params }));
  tour = (id: string) => this.get<TourDetail>(`/tours/${id}`);
  createTour = (body: {
    courierId: string;
    plannedDate: string;
    agencyId?: string;
    notes?: string;
    shipmentIds?: string[];
  }) => this.post<TourDetail>('/tours', body);
  addTourStops = (id: string, shipmentIds: string[]) =>
    this.post<TourDetail>(`/tours/${id}/assignments`, { shipmentIds });
  removeTourStop = (id: string, shipmentId: string) =>
    this.delete<TourDetail>(`/tours/${id}/assignments/${shipmentId}`);
  reorderTour = (id: string, shipmentIds: string[]) =>
    this.post<TourDetail>(`/tours/${id}/reorder`, { shipmentIds });
  readyTour = (id: string) => this.post<TourDetail>(`/tours/${id}/ready`);
  cancelTour = (id: string) => this.post<TourDetail>(`/tours/${id}/cancel`);
  tourTrace = (id: string) =>
    this.get<{
      tour: { id: string; code: string };
      points: { latitude: number; longitude: number; capturedAt: string }[];
    }>(`/tours/${id}/trace`);
  liveCouriers = () => this.get<LiveCourier[]>('/locations/live');
  simulatorRoute = (from: [number, number], to: [number, number]) =>
    this.get<{ distanceM: number; durationS: number; path: [number, number][] }>(
      '/locations/simulator/route',
      { fromLat: from[0], fromLng: from[1], toLat: to[0], toLng: to[1] }
    );
  // --- Dispatch board ---
  dispatchBoard = () => this.get<DispatchBoard>('/dispatch/board');
  dispatchAssign = (shipmentIds: string[], courierId: string) =>
    this.post<{ tourId: string }>('/dispatch/assign', { shipmentIds, courierId });
  dispatchUnassign = (shipmentId: string) =>
    this.post<{ ok: true }>('/dispatch/unassign', { shipmentId });
  dispatchLocate = (shipmentId: string, at?: [number, number]) =>
    this.post<{ latitude: number; longitude: number }>(
      `/dispatch/parcels/${shipmentId}/locate`,
      at ? { latitude: at[0], longitude: at[1] } : {}
    );
  dispatchRoute = (tourId: string) => this.get<RoadRoute>(`/dispatch/tours/${tourId}/route`);
  dispatchOptimize = (tourId: string) =>
    this.post<RoadRoute>(`/dispatch/tours/${tourId}/optimize`, {});
  dispatchSend = (tourId: string) => this.post<{ ok: true }>(`/dispatch/tours/${tourId}/send`, {});
  dispatchDemo = (tourId: string, speedKmh: number) =>
    this.post<DemoDriveStatus>(`/dispatch/tours/${tourId}/demo`, { speedKmh });
  dispatchStopDemo = (tourId: string) =>
    this.delete<DemoDriveStatus>(`/dispatch/tours/${tourId}/demo`);
  geoSearch = (q: string, near?: [number, number]) =>
    this.get<GeocodedAddress[]>('/geo/search', {
      q,
      ...(near && { lat: near[0], lng: near[1] }),
    });
  geoReverse = (lat: number, lng: number) =>
    this.get<GeocodedAddress | null>('/geo/reverse', { lat, lng });

  simulatorStatus = () => this.get<{ enabled: boolean }>('/locations/simulator');
  simulatePosition = (
    tourId: string,
    fix: { latitude: number; longitude: number; speedMps?: number; heading?: number }
  ) => this.post<{ accepted: number; ignored: number }>(`/tours/${tourId}/simulator/position`, fix);

  // --- Dashboard -----------------------------------------------------------------
  dashboardSummary = (days: number) => this.get<DashboardSummary>('/dashboard/summary', { days });
  dashboardVolume = (days: number) => this.get<VolumeSeries>('/dashboard/shipments', { days });
  dashboardPerformance = (days: number) =>
    this.get<Performance>('/dashboard/delivery-performance', { days });

  // --- Courier app ------------------------------------------------------------------
  courierMe = () => this.get<CourierMe>('/couriers/me');
  myMissions = () => this.get<Mission[]>('/couriers/me/missions');
  myMission = (shipmentId: string) => this.get<Mission>(`/couriers/me/missions/${shipmentId}`);
  myTours = () => this.get<CourierTour[]>('/couriers/me/tours');
  myTour = (id: string) => this.get<TourDetail>(`/couriers/me/tours/${id}`);
  myHistory = () =>
    this.get<
      {
        id: string;
        outcome: DeliveryOutcome;
        occurredAt: string;
        reason: string | null;
        shipment: { id: string; trackingNumber: string; recipient: { name: string; city: string } };
      }[]
    >('/couriers/me/history');
  startTour = (id: string) => this.post<TourDetail>(`/tours/${id}/start`);
  pauseTour = (id: string) => this.post<TourDetail>(`/tours/${id}/stop`);
  resumeTour = (id: string) => this.post<TourDetail>(`/tours/${id}/resume`);
  completeTour = (id: string) => this.post<TourDetail>(`/tours/${id}/complete`);
  reportLocation = (tourId: string, points: LocationPoint[]) =>
    this.post<{ accepted: number; ignored: number }>('/couriers/me/location', { tourId, points });
  stopSharing = (tourId: string) => this.post('/couriers/me/location/stop', { tourId });
  startSharing = (tourId: string) => this.post('/couriers/me/location/start', { tourId });
  scan = (body: {
    code: string;
    context: ScanContext;
    idempotencyKey: string;
    agencyId?: string;
    reason?: string;
    occurredAt?: string;
    latitude?: number;
    longitude?: number;
  }) => this.post<ScanResponse>('/scans', body);

  submitProof = (shipmentId: string, input: ProofInput) => {
    const form = new FormData();
    const { signature, photo, ...fields } = input;
    for (const [k, v] of Object.entries(fields))
      if (v !== undefined && v !== '') form.append(k, String(v));
    if (signature) form.append('signature', signature, 'signature.png');
    if (photo) form.append('photo', photo, 'photo.jpg');
    return this.post<{ proof: { id: string }; replayed: boolean }>(
      `/shipments/${shipmentId}/proof-of-delivery`,
      form
    );
  };

  // --- Platform ----------------------------------------------------------------------
  platformStats = () =>
    this.get<{
      organizations: number;
      activeOrganizations: number;
      users: number;
      shipments: number;
      delivered: number;
      activeTours: number;
    }>('/platform/stats');
  platformOrganizations = (search = '', page = 1) =>
    this.get<Paginated<PlatformOrganization>>(
      '/platform/organizations',
      clean({ search, page, limit: 20 })
    );
  platformOrganization = (id: string) =>
    this.get<PlatformOrganizationDetail>(`/platform/organizations/${id}`);
  createPlatformOrganization = (body: {
    name: string;
    slug: string;
    countryCode: string;
    timezone: string;
    defaultLocale: string;
    defaultCurrency: string;
    owner: { email: string; firstName: string; lastName: string };
  }) =>
    this.post<{ organization: Organization; owner: { email: string; temporaryPassword: string } }>(
      '/platform/organizations',
      body
    );
  setOrganizationStatus = (id: string, body: { active: boolean; reason?: string }) =>
    this.post<PlatformOrganizationDetail>(`/platform/organizations/${id}/status`, body);
  stepUp = (password: string) => this.post('/auth/step-up', { password });

  // --- Public ---------------------------------------------------------------------------
  track = (trackingNumber: string) =>
    this.get<PublicTracking>(`/tracking/${encodeURIComponent(trackingNumber.trim())}`);
  countries = (lang: string) => this.get<CountryInfo[]>('/countries', { lang });
  carriers = () => this.get<Carrier[]>('/public/carriers');
  quote = (q: {
    fromCountry: string;
    toCountry: string;
    weightKg: number;
    lengthCm?: number;
    widthCm?: number;
    heightCm?: number;
  }) => this.get<QuoteResult>('/public/quote', clean(q));
  points = (q: { q?: string; country?: string; carrierId?: string }) =>
    this.get<PublicPoint[]>('/public/points', clean(q));
  contact = (body: {
    kind: ContactKind;
    name: string;
    email: string;
    phone?: string;
    company?: string;
    trackingNumber?: string;
    subject: string;
    message: string;
    /** Anti-spam: hidden field, always empty for people. */
    website?: string;
    /** Anti-spam: time spent on the form. */
    fillMs?: number;
  }) => this.post<{ reference: string }>('/public/contact', body);
  verifyRecipient = (trackingNumber: string, code: string) =>
    this.post<{ token: string; expiresInSeconds: number }>(
      `/tracking/${encodeURIComponent(trackingNumber)}/recipient/verify`,
      { code }
    );
  recipientOptions = (trackingNumber: string, token: string) =>
    this.get<RecipientOptions>(
      `/tracking/${encodeURIComponent(trackingNumber)}/recipient/options`,
      {
        token,
      }
    );
  liveDelivery = (trackingNumber: string, token?: string | null) =>
    this.get<LiveDelivery>(
      `/tracking/${encodeURIComponent(trackingNumber)}/recipient/live`,
      token ? { token } : undefined
    );
  recipientRequest = (
    trackingNumber: string,
    body: {
      token: string;
      type: DeliveryRequestType;
      requestedDate?: string;
      agencyId?: string;
      instructions?: string;
    }
  ) => this.post(`/tracking/${encodeURIComponent(trackingNumber)}/recipient/requests`, body);

  // --- Customer space ------------------------------------------------------------------
  myShipments = () => this.get<MyShipment[]>('/me/shipments');
  myShipment = (id: string) => this.get<MyShipment>(`/me/shipments/${id}`);
  myShipmentQr = (id: string) => this.getText(`/me/shipments/${id}/qr.svg`);
  cancelMyShipment = (id: string) => this.post<MyShipment>(`/me/shipments/${id}/cancel`);
  book = (body: {
    carrierId: string;
    service: ServiceLevel;
    fromCountry: string;
    parcel: {
      weightKg: number;
      lengthCm?: number;
      widthCm?: number;
      heightCm?: number;
      description?: string;
    };
    recipient: RecipientInput;
    dropoffAgencyId?: string;
    relayAgencyId?: string;
    pickup?: {
      addressLine1: string;
      addressLine2?: string;
      city: string;
      postalCode?: string;
      countryCode: string;
      phone: string;
      instructions?: string;
    };
  }) => this.post<MyShipment>('/me/bookings', body);
  register = (body: { email: string; password: string; firstName: string; lastName: string }) =>
    this.post<{ message: string }>('/auth/register', body);
  verifyEmailCode = (email: string, code: string) =>
    this.post<{ message: string }>('/auth/verify-email/code', { email, code });
  resendVerification = (email: string) => this.post('/auth/resend-verification', { email });

  // --- Inboxes -----------------------------------------------------------------------------
  inbox = (status: RequestStatus = 'PENDING') => this.get<Inbox>('/requests', { status });
  handleDeliveryRequest = (id: string, status: RequestStatus) =>
    this.patch(`/requests/delivery/${id}`, { status });
  handleMessage = (id: string, status: RequestStatus) =>
    this.patch(`/requests/messages/${id}`, { status });
  platformInbox = (status: RequestStatus = 'PENDING', kind?: ContactKind) =>
    this.get<ContactMessage[]>('/platform/requests', clean({ status, kind }));
  handlePlatformMessage = (id: string, status: RequestStatus) =>
    this.patch(`/platform/requests/${id}`, { status });
  approveBusinessRequest = (
    id: string,
    body: OrganizationFields & { owner?: { firstName: string; lastName: string } }
  ) => this.post<ApprovedBusinessRequest>(`/platform/requests/${id}/approve`, body);
}

export const logisticsApi = new LogisticsApi();
