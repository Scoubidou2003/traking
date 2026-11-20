import request from 'supertest';
import { ConfigService } from '@/server/config';
import { randomUUID } from 'crypto';
import { TestContext, createTestApp } from './utils/app.factory';
import { createAccount, createSystemAdmin, loginAs } from './utils/auth';

/**
 * HexaTrace logistics flows end to end: tenant isolation, shipment lifecycle,
 * scans, tours, GPS reporting, proof of delivery and public tracking privacy.
 */

// 1×1 transparent PNG — a real image, so the magic-byte check accepts it.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const TRACKING = /^HXT-\d{2}-[0-9A-Z]{8}-[0-9A-Z]$/;

type Org = {
  tenantId: string;
  agencyId: string;
  owner: string;
  dispatcher: string;
  courier: string;
  courierId: string;
};

describe('Logistics (e2e)', () => {
  let ctx: TestContext;
  let http: ReturnType<typeof request>;
  let orgA: Org;
  let orgB: Org;

  const key = () => `k-${randomUUID()}`;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function member(tenantId: string, email: string, role: string) {
    const acc = await createAccount(ctx.prisma, { email, tenantId });
    const r = await ctx.prisma.role.findUniqueOrThrow({ where: { name: role } });
    await ctx.prisma.userRole.create({ data: { userId: acc.id, roleId: r.id } });
    return acc;
  }

  async function setupOrg(slug: string): Promise<Org> {
    const tenant = await ctx.prisma.tenant.create({ data: { name: slug.toUpperCase(), slug } });
    const agency = await ctx.prisma.agency.create({
      data: { tenantId: tenant.id, name: 'Hub', code: 'HUB-1', city: 'Lyon', countryCode: 'FR' },
    });
    const owner = await member(tenant.id, `owner@${slug}.test`, 'ORGANIZATION_OWNER');
    const dispatcher = await member(tenant.id, `dispatch@${slug}.test`, 'DISPATCHER');
    const courier = await member(tenant.id, `courier@${slug}.test`, 'COURIER');
    const profile = await ctx.prisma.courierProfile.create({
      data: { tenantId: tenant.id, userId: courier.id, displayName: `Courier ${slug}` },
    });
    const [o, d, c] = await Promise.all([
      loginAs(ctx.app, owner.email),
      loginAs(ctx.app, dispatcher.email),
      loginAs(ctx.app, courier.email),
    ]);
    return {
      tenantId: tenant.id,
      agencyId: agency.id,
      owner: o.accessToken,
      dispatcher: d.accessToken,
      courier: c.accessToken,
      courierId: profile.id,
    };
  }

  async function createShipment(org: Org, extra: Record<string, unknown> = {}) {
    const res = await http
      .post('/api/v1/shipments')
      .set(auth(org.dispatcher))
      .send({
        destinationAgencyId: org.agencyId,
        recipient: {
          name: 'Claire Martin',
          phone: '+33612345678',
          email: 'claire@example.com',
          addressLine1: '12 rue des Lilas',
          city: 'Lyon',
          postalCode: '69003',
          countryCode: 'FR',
        },
        ...extra,
      })
      .expect(201);
    return res.body as { id: string; trackingNumber: string; status: string };
  }

  /** Planned tour with the shipment, started by the courier → OUT_FOR_DELIVERY. */
  async function onTour(org: Org, shipmentId: string) {
    const tour = await http
      .post('/api/v1/tours')
      .set(auth(org.dispatcher))
      .send({
        courierId: org.courierId,
        plannedDate: new Date().toISOString().slice(0, 10),
        shipmentIds: [shipmentId],
      })
      .expect(201);
    await http.post(`/api/v1/tours/${tour.body.id}/start`).set(auth(org.courier)).expect(200);
    return tour.body.id as string;
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    http = request(ctx.app.getHttpServer());
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.reset();
    orgA = await setupOrg('alpha');
    orgB = await setupOrg('beta');
  });

  describe('shipments', () => {
    it('creates a shipment with a random, well-formed tracking number and a CREATED event', async () => {
      const s = await createShipment(orgA);
      expect(s.trackingNumber).toMatch(TRACKING);
      expect(s.status).toBe('CREATED');
      const events = await http
        .get(`/api/v1/shipments/${s.id}/events`)
        .set(auth(orgA.dispatcher))
        .expect(200);
      expect(events.body).toHaveLength(1);
      expect(events.body[0].toStatus).toBe('CREATED');
      const other = await createShipment(orgA);
      expect(other.trackingNumber).not.toBe(s.trackingNumber);
    });

    it('refuses DELIVERED without proof and transitions that need a reason', async () => {
      const s = await createShipment(orgA);
      const delivered = await http
        .post(`/api/v1/shipments/${s.id}/transitions`)
        .set(auth(orgA.dispatcher))
        .send({ status: 'DELIVERED' })
        .expect(422);
      expect(delivered.body.errorCode).toBe('PROOF_REQUIRED');
      const hold = await http
        .post(`/api/v1/shipments/${s.id}/transitions`)
        .set(auth(orgA.dispatcher))
        .send({ status: 'ON_HOLD' })
        .expect(422);
      expect(hold.body.errorCode).toBe('REASON_REQUIRED');
    });

    it('requires the collection point of a RELAY parcel', async () => {
      const res = await http
        .post('/api/v1/shipments')
        .set(auth(orgA.dispatcher))
        .send({
          serviceLevel: 'RELAY',
          recipient: { name: 'Claire Martin', addressLine1: 'x 1', city: 'Lyon', countryCode: 'FR' },
        })
        .expect(422);
      expect(res.body.message).toBe('Choose the collection point');
      await http
        .post('/api/v1/shipments')
        .set(auth(orgA.dispatcher))
        .send({
          serviceLevel: 'OVERNIGHT',
          recipient: { name: 'Claire Martin', addressLine1: 'x 1', city: 'Lyon', countryCode: 'FR' },
        })
        .expect(400);
    });

    it('makes a cancelled shipment terminal', async () => {
      const s = await createShipment(orgA);
      await http
        .post(`/api/v1/shipments/${s.id}/cancel`)
        .set(auth(orgA.dispatcher))
        .send({ reason: 'Order withdrawn' })
        .expect(200);
      const again = await http
        .post(`/api/v1/shipments/${s.id}/transitions`)
        .set(auth(orgA.dispatcher))
        .send({ status: 'PICKED_UP' })
        .expect(409);
      expect(again.body.errorCode).toBe('INVALID_TRANSITION');
      await http
        .patch(`/api/v1/shipments/${s.id}`)
        .set(auth(orgA.dispatcher))
        .send({ description: 'x' })
        .expect(409);
    });

    it('lets a courier neither create nor assign shipments', async () => {
      await http.post('/api/v1/shipments').set(auth(orgA.courier)).send({}).expect(403);
      const s = await createShipment(orgA);
      await http
        .post(`/api/v1/shipments/${s.id}/assign`)
        .set(auth(orgA.courier))
        .send({ courierId: orgA.courierId })
        .expect(403);
    });
  });

  describe('tenant isolation', () => {
    it('hides another organization’s shipments everywhere', async () => {
      const s = await createShipment(orgA);
      await http.get(`/api/v1/shipments/${s.id}`).set(auth(orgB.owner)).expect(404);
      const list = await http.get('/api/v1/shipments').set(auth(orgB.owner)).expect(200);
      expect(list.body.total).toBe(0);
      await http
        .post(`/api/v1/shipments/${s.id}/assign`)
        .set(auth(orgB.dispatcher))
        .send({ courierId: orgB.courierId })
        .expect(404);
      await http
        .post('/api/v1/scans')
        .set(auth(orgB.dispatcher))
        .send({ code: s.trackingNumber, context: 'PICKUP', idempotencyKey: key() })
        .expect(404);
      // Cross-tenant courier cannot be used either.
      await http
        .post(`/api/v1/shipments/${s.id}/assign`)
        .set(auth(orgA.dispatcher))
        .send({ courierId: orgB.courierId })
        .expect(404);
    });

    it('keeps the live map and couriers per organization', async () => {
      const couriers = await http.get('/api/v1/couriers').set(auth(orgB.owner)).expect(200);
      expect(couriers.body.map((c: { id: string }) => c.id)).toEqual([orgB.courierId]);
    });

    it('blocks members of a suspended organization', async () => {
      await ctx.prisma.tenant.update({ where: { id: orgA.tenantId }, data: { isActive: false } });
      await http.get('/api/v1/shipments').set(auth(orgA.owner)).expect(401);
    });

    it('keeps the platform operator out of company parcels', async () => {
      const sys = await createSystemAdmin(ctx.prisma, 'root@platform.test');
      const { accessToken } = await loginAs(ctx.app, sys.email);
      await http.get('/api/v1/shipments').set(auth(accessToken)).expect(403);
      const orgs = await http
        .get('/api/v1/platform/organizations')
        .set(auth(accessToken))
        .expect(200);
      expect(orgs.body.total).toBe(2);
    });
  });

  describe('scans', () => {
    it('treats replays and repeated scans as ALREADY_PROCESSED without duplicate events', async () => {
      const s = await createShipment(orgA);
      const k = key();
      const first = await http
        .post('/api/v1/scans')
        .set(auth(orgA.dispatcher))
        .send({
          code: `https://track.example/track/${s.trackingNumber}`,
          context: 'PICKUP',
          idempotencyKey: k,
        })
        .expect(200);
      expect(first.body.result).toBe('ACCEPTED');
      expect(first.body.shipment.status).toBe('PICKED_UP');
      const replay = await http
        .post('/api/v1/scans')
        .set(auth(orgA.dispatcher))
        .send({ code: s.trackingNumber, context: 'PICKUP', idempotencyKey: k })
        .expect(200);
      expect(replay.body.result).toBe('ALREADY_PROCESSED');
      const rescan = await http
        .post('/api/v1/scans')
        .set(auth(orgA.dispatcher))
        .send({ code: s.trackingNumber, context: 'PICKUP', idempotencyKey: key() })
        .expect(200);
      expect(rescan.body.result).toBe('ALREADY_PROCESSED');
      const count = await ctx.prisma.shipmentEvent.count({
        where: { shipmentId: s.id, toStatus: 'PICKED_UP' },
      });
      expect(count).toBe(1);
    });

    it('rejects invalid codes and parcels not assigned to the courier', async () => {
      await http
        .post('/api/v1/scans')
        .set(auth(orgA.courier))
        .send({ code: 'not-a-parcel', context: 'IDENTIFY', idempotencyKey: key() })
        .expect(400);
      const s = await createShipment(orgA);
      const res = await http
        .post('/api/v1/scans')
        .set(auth(orgA.courier))
        .send({ code: s.trackingNumber, context: 'IDENTIFY', idempotencyKey: key() })
        .expect(403);
      expect(res.body.errorCode).toBe('NOT_ASSIGNED');
    });
  });

  describe('tour, GPS and proof of delivery', () => {
    it('runs a full delivery', async () => {
      const s = await createShipment(orgA);
      const tour = await http
        .post('/api/v1/tours')
        .set(auth(orgA.dispatcher))
        .send({
          courierId: orgA.courierId,
          plannedDate: new Date().toISOString().slice(0, 10),
          shipmentIds: [s.id],
        })
        .expect(201);
      const tourId = tour.body.id as string;
      const point = {
        latitude: 45.76,
        longitude: 4.84,
        accuracyM: 12,
        capturedAt: new Date().toISOString(),
      };

      // No position outside a started tour.
      const early = await http
        .post('/api/v1/couriers/me/location')
        .set(auth(orgA.courier))
        .send({ tourId, points: [point] })
        .expect(409);
      expect(early.body.errorCode).toBe('TRACKING_NOT_ACTIVE');

      // Another courier cannot start this tour.
      await http.post(`/api/v1/tours/${tourId}/start`).set(auth(orgB.courier)).expect(404);
      await http.post(`/api/v1/tours/${tourId}/start`).set(auth(orgA.courier)).expect(200);
      const missions = await http
        .get('/api/v1/couriers/me/missions')
        .set(auth(orgA.courier))
        .expect(200);
      expect(missions.body[0].status).toBe('OUT_FOR_DELIVERY');

      const pos = await http
        .post('/api/v1/couriers/me/location')
        .set(auth(orgA.courier))
        .send({ tourId, points: [{ ...point, capturedAt: new Date().toISOString() }] })
        .expect(200);
      expect(pos.body.accepted).toBe(1);
      const same = await http
        .post('/api/v1/couriers/me/location')
        .set(auth(orgA.courier))
        .send({
          tourId,
          points: [{ ...point, capturedAt: new Date(Date.now() + 1000).toISOString() }],
        })
        .expect(200);
      expect(same.body).toMatchObject({ accepted: 0, ignored: 1 });

      const live = await http.get('/api/v1/locations/live').set(auth(orgA.dispatcher)).expect(200);
      expect(live.body[0].position.latitude).toBeCloseTo(45.76);
      const liveB = await http.get('/api/v1/locations/live').set(auth(orgB.dispatcher)).expect(200);
      expect(liveB.body).toHaveLength(0);

      // Tour cannot complete while the parcel is out.
      const blocked = await http
        .post(`/api/v1/tours/${tourId}/complete`)
        .set(auth(orgA.courier))
        .expect(409);
      expect(blocked.body.errorCode).toBe('TOUR_HAS_PENDING_STOPS');

      // Default proof policy: signature or photo + recipient name.
      const missing = await http
        .post(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgA.courier))
        .field('outcome', 'DELIVERED')
        .field('idempotencyKey', key())
        .expect(422);
      expect(missing.body.errorCode).toBe('PROOF_MISSING');

      const bad = await http
        .post(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgA.courier))
        .field('outcome', 'DELIVERED')
        .field('recipientName', 'Claire')
        .field('idempotencyKey', key())
        .attach('signature', Buffer.from('<svg>not a png</svg>'), {
          filename: 'sig.png',
          contentType: 'image/png',
        })
        .expect(415);
      expect(bad.body.statusCode).toBe(415);

      const k = key();
      const ok = await http
        .post(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgA.courier))
        .field('outcome', 'DELIVERED')
        .field('recipientName', 'Claire')
        .field('idempotencyKey', k)
        .attach('signature', PNG, { filename: 'sig.png', contentType: 'image/png' })
        .expect(201);
      expect(ok.body.replayed).toBe(false);
      const replay = await http
        .post(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgA.courier))
        .field('outcome', 'DELIVERED')
        .field('recipientName', 'Claire')
        .field('idempotencyKey', k)
        .attach('signature', PNG, { filename: 'sig.png', contentType: 'image/png' })
        .expect(201);
      expect(replay.body.replayed).toBe(true);
      expect(await ctx.prisma.deliveryProof.count({ where: { shipmentId: s.id } })).toBe(1);
      expect(ctx.storage.objects.size).toBe(1);

      const detail = await http
        .get(`/api/v1/shipments/${s.id}`)
        .set(auth(orgA.dispatcher))
        .expect(200);
      expect(detail.body.status).toBe('DELIVERED');
      expect(detail.body.proofs[0]).not.toHaveProperty('signatureKey');

      // Proof files: dispatcher gets signed URLs, other org gets nothing.
      const proofs = await http
        .get(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgA.dispatcher))
        .expect(200);
      expect(proofs.body[0].signatureUrl).toContain('signed=1');
      await http
        .get(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgB.owner))
        .expect(404);

      await http.post(`/api/v1/tours/${tourId}/complete`).set(auth(orgA.courier)).expect(200);
      const after = await http
        .post('/api/v1/couriers/me/location')
        .set(auth(orgA.courier))
        .send({ tourId, points: [point] })
        .expect(409);
      expect(after.body.errorCode).toBe('TRACKING_NOT_ACTIVE');
    });

    it('shows on the live map a fix taken just before the tour start (device clock skew)', async () => {
      const s = await createShipment(orgA);
      const tourId = await onTour(orgA, s.id);
      const capturedAt = new Date(Date.now() - 30_000).toISOString();
      await http
        .post('/api/v1/couriers/me/location')
        .set(auth(orgA.courier))
        .send({ tourId, points: [{ latitude: 4.05, longitude: 9.7, accuracyM: 20, capturedAt }] })
        .expect(200);
      const live = await http.get('/api/v1/locations/live').set(auth(orgA.dispatcher)).expect(200);
      expect(live.body[0].position).toMatchObject({ latitude: 4.05, longitude: 9.7, stale: false });
    });

    it('lets staff drive a courier with the GPS simulator only when it is enabled', async () => {
      const s = await createShipment(orgA);
      const tourId = await onTour(orgA, s.id);
      const url = `/api/v1/tours/${tourId}/simulator/position`;
      const fix = { latitude: 45.76, longitude: 4.84, speedMps: 10, heading: 90 };
      const config = ctx.app.get(ConfigService);
      const previous = config.get<string>('GPS_SIMULATOR_ENABLED');
      try {
        config.set('GPS_SIMULATOR_ENABLED', 'false');
        const off = await http.post(url).set(auth(orgA.dispatcher)).send(fix).expect(403);
        expect(off.body.errorCode).toBe('SIMULATOR_DISABLED');
        const routeUrl =
          '/api/v1/locations/simulator/route?fromLat=45.76&fromLng=4.84&toLat=45.75&toLng=4.85';
        const noRoute = await http.get(routeUrl).set(auth(orgA.dispatcher)).expect(403);
        expect(noRoute.body.errorCode).toBe('SIMULATOR_DISABLED');
        await http.get(routeUrl).set(auth(orgA.courier)).expect(403);

        config.set('GPS_SIMULATOR_ENABLED', 'true');
        const status = await http
          .get('/api/v1/locations/simulator')
          .set(auth(orgA.dispatcher))
          .expect(200);
        expect(status.body).toEqual({ enabled: true });
        await http.post(url).set(auth(orgA.courier)).send(fix).expect(403);
        await http.post(url).set(auth(orgB.dispatcher)).send(fix).expect(404);
        const ok = await http.post(url).set(auth(orgA.dispatcher)).send(fix).expect(200);
        expect(ok.body.accepted).toBe(1);

        const stored = await ctx.prisma.courierLocation.findMany({ where: { tourId } });
        expect(stored).toHaveLength(1);
        expect(stored[0]).toMatchObject({ source: 'simulator', latitude: 45.76 });
        const live = await http
          .get('/api/v1/locations/live')
          .set(auth(orgA.dispatcher))
          .expect(200);
        expect(live.body[0].position).toMatchObject({ latitude: 45.76, longitude: 4.84 });
        const audit = await ctx.prisma.auditLog.findMany({
          where: { action: 'GPS_SIMULATION_STARTED', resourceId: tourId },
        });
        expect(audit).toHaveLength(1);

        await http
          .post('/api/v1/couriers/me/location/stop')
          .set(auth(orgA.courier))
          .send({ tourId })
          .expect(200);
        const paused = await http.post(url).set(auth(orgA.dispatcher)).send(fix).expect(409);
        expect(paused.body.errorCode).toBe('TRACKING_NOT_ACTIVE');
      } finally {
        config.set('GPS_SIMULATOR_ENABLED', previous);
      }
    });

    it('stops accepting positions once the courier stops sharing', async () => {
      const s = await createShipment(orgA);
      const tourId = await onTour(orgA, s.id);
      await http
        .post('/api/v1/couriers/me/location/stop')
        .set(auth(orgA.courier))
        .send({ tourId })
        .expect(200);
      await http
        .post('/api/v1/couriers/me/location')
        .set(auth(orgA.courier))
        .send({
          tourId,
          points: [{ latitude: 1, longitude: 1, capturedAt: new Date().toISOString() }],
        })
        .expect(409);
    });

    it('requires a reason for a failed delivery and counts the attempt', async () => {
      const s = await createShipment(orgA);
      await onTour(orgA, s.id);
      await http
        .post(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgA.courier))
        .field('outcome', 'FAILED')
        .field('idempotencyKey', key())
        .expect(422);
      await http
        .post(`/api/v1/shipments/${s.id}/proof-of-delivery`)
        .set(auth(orgA.courier))
        .field('outcome', 'FAILED')
        .field('reason', 'Address not found')
        .field('idempotencyKey', key())
        .expect(201);
      const row = await ctx.prisma.shipment.findUniqueOrThrow({ where: { id: s.id } });
      expect(row.status).toBe('DELIVERY_FAILED');
      expect(row.failedAttempts).toBe(1);
    });
  });

  describe('public tracking', () => {
    it('shows the journey without any personal or internal data', async () => {
      const s = await createShipment(orgA);
      const res = await http.get(`/api/v1/tracking/${s.trackingNumber.toLowerCase()}`).expect(200);
      expect(res.headers['x-robots-tag']).toContain('noindex');
      expect(res.body.status).toBe('CREATED');
      const raw = JSON.stringify(res.body);
      for (const secret of [
        'Claire',
        'Martin',
        '612345678',
        'claire@example.com',
        'rue des Lilas',
        '69003',
      ]) {
        expect(raw).not.toContain(secret);
      }
      expect(res.body.destination).toEqual({ kind: 'HOME', city: 'Lyon', countryCode: 'FR' });
    });

    it('shows the departure agency and the collection point chosen at creation', async () => {
      const relay = await ctx.prisma.agency.create({
        data: {
          tenantId: orgA.tenantId,
          name: 'Relais Gare',
          code: 'RL-1',
          addressLine1: '1 place de la Gare',
          postalCode: '69007',
          city: 'Lyon',
          countryCode: 'FR',
          latitude: 45.75,
          longitude: 4.84,
        },
      });
      const s = await createShipment(orgA, {
        originAgencyId: orgA.agencyId,
        destinationAgencyId: relay.id,
        serviceLevel: 'RELAY',
      });
      const res = await http.get(`/api/v1/tracking/${s.trackingNumber}`).expect(200);
      expect(res.body.origin).toMatchObject({ name: 'Hub', city: 'Lyon', countryCode: 'FR' });
      expect(res.body.destination).toMatchObject({
        kind: 'RELAY',
        name: 'Relais Gare',
        addressLine1: '1 place de la Gare',
        latitude: 45.75,
        longitude: 4.84,
      });
      // The recipient's own address stays private.
      expect(JSON.stringify(res.body)).not.toContain('rue des Lilas');

      const detail = await http
        .get(`/api/v1/shipments/${s.id}`)
        .set(auth(orgA.dispatcher))
        .expect(200);
      expect(detail.body.serviceLevel).toBe('RELAY');
      expect(detail.body.destinationAgency).toMatchObject({
        id: relay.id,
        addressLine1: '1 place de la Gare',
        latitude: 45.75,
      });
      expect(detail.body.originAgency).toMatchObject({ id: orgA.agencyId, city: 'Lyon' });
    });

    it('answers 404 for malformed and unknown numbers alike', async () => {
      const malformed = await http.get('/api/v1/tracking/HXT-26-AAAAAAAA-Q').expect(404);
      const unknown = await http.get('/api/v1/tracking/abc').expect(404);
      expect(malformed.body.message).toBe(unknown.body.message);
    });
  });

  describe('members', () => {
    it('lets an owner add a courier and never grant a role at or above their own', async () => {
      const created = await http
        .post('/api/v1/couriers')
        .set(auth(orgA.owner))
        .send({
          email: 'new.courier@alpha.test',
          firstName: 'Nina',
          lastName: 'Diallo',
          phone: '+237690000000',
        })
        .expect(201);
      expect(created.body.temporaryPassword).toEqual(expect.any(String));
      const user = await ctx.prisma.user.findUniqueOrThrow({
        where: { email: 'new.courier@alpha.test' },
      });
      expect(user.tenantId).toBe(orgA.tenantId);
      expect(user.mustChangePassword).toBe(true);

      await http
        .post('/api/v1/organizations/current/members')
        .set(auth(orgA.owner))
        .send({ email: 'x@alpha.test', firstName: 'X', lastName: 'Y', role: 'ORGANIZATION_OWNER' })
        .expect(403);
      await http
        .post('/api/v1/organizations/current/members')
        .set(auth(orgA.dispatcher))
        .send({ email: 'y@alpha.test', firstName: 'X', lastName: 'Y', role: 'COURIER' })
        .expect(403);
    });
  });
});
