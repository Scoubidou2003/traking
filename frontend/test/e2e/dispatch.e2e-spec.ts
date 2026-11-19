import request from 'supertest';
import { ConfigService } from '@/server/config';
import { TestContext, createTestApp } from './utils/app.factory';
import { createAccount, loginAs } from './utils/auth';

/**
 * One-screen dispatch: board, giving parcels to a courier (tour created on the
 * fly), taking one back, sending the tour, and the demo drive guard rails.
 */
describe('Dispatch (e2e)', () => {
  let ctx: TestContext;
  let http: ReturnType<typeof request>;
  let tenantId: string;
  let dispatcher: string;
  let courierToken: string;
  let courierId: string;
  let otherDispatcher: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function member(tenant: string, email: string, role: string) {
    const acc = await createAccount(ctx.prisma, { email, tenantId: tenant });
    const r = await ctx.prisma.role.findUniqueOrThrow({ where: { name: role } });
    await ctx.prisma.userRole.create({ data: { userId: acc.id, roleId: r.id } });
    return acc;
  }

  async function parcel(name: string, latitude: number, longitude: number) {
    const res = await http
      .post('/api/v1/shipments')
      .set(auth(dispatcher))
      .send({
        recipient: {
          name,
          addressLine1: '1 rue de la Paix',
          city: 'Lyon',
          postalCode: '69002',
          countryCode: 'FR',
          latitude,
          longitude,
        },
      })
      .expect(201);
    return res.body.id as string;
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
    const tenant = await ctx.prisma.tenant.create({ data: { name: 'Disp', slug: 'disp' } });
    tenantId = tenant.id;
    const d = await member(tenantId, 'dispatch@disp.test', 'DISPATCHER');
    const c = await member(tenantId, 'courier@disp.test', 'COURIER');
    courierId = (
      await ctx.prisma.courierProfile.create({
        data: { tenantId, userId: c.id, displayName: 'Awa' },
      })
    ).id;
    const other = await ctx.prisma.tenant.create({ data: { name: 'Other', slug: 'other' } });
    const o = await member(other.id, 'dispatch@other.test', 'DISPATCHER');
    [dispatcher, courierToken, otherDispatcher] = (
      await Promise.all([
        loginAs(ctx.app, d.email),
        loginAs(ctx.app, c.email),
        loginAs(ctx.app, o.email),
      ])
    ).map((s) => s.accessToken);
  });

  it('gives parcels to a courier, creating then reusing today’s tour', async () => {
    const a = await parcel('Alice', 45.76, 4.84);
    const b = await parcel('Bob', 45.75, 4.85);

    let board = await http.get('/api/v1/dispatch/board').set(auth(dispatcher)).expect(200);
    expect(board.body.unassigned.map((s: { id: string }) => s.id).sort()).toEqual([a, b].sort());
    expect(board.body.couriers[0]).toMatchObject({ displayName: 'Awa', tour: null });

    const first = await http
      .post('/api/v1/dispatch/assign')
      .set(auth(dispatcher))
      .send({ shipmentIds: [a], courierId })
      .expect(200);
    const second = await http
      .post('/api/v1/dispatch/assign')
      .set(auth(dispatcher))
      .send({ shipmentIds: [b], courierId })
      .expect(200);
    expect(second.body.tourId).toBe(first.body.tourId);

    board = await http.get('/api/v1/dispatch/board').set(auth(dispatcher)).expect(200);
    expect(board.body.unassigned).toHaveLength(0);
    const tour = board.body.couriers[0].tour;
    expect(tour.stops.map((s: { shipment: { id: string } }) => s.shipment.id)).toEqual([a, b]);
    expect(tour.stops[0].shipment.recipient).toMatchObject({ latitude: 45.76, longitude: 4.84 });

    await http
      .post('/api/v1/dispatch/unassign')
      .set(auth(dispatcher))
      .send({ shipmentId: b })
      .expect(200);
    await http.post(`/api/v1/dispatch/tours/${tour.id}/send`).set(auth(dispatcher)).expect(200);
    board = await http.get('/api/v1/dispatch/board').set(auth(dispatcher)).expect(200);
    expect(board.body.unassigned.map((s: { id: string }) => s.id)).toEqual([b]);
    expect(board.body.couriers[0].tour).toMatchObject({ status: 'READY' });
    expect(board.body.couriers[0].tour.stops).toHaveLength(1);
  });

  it('keeps the board and its shortcuts inside the organization', async () => {
    const a = await parcel('Alice', 45.76, 4.84);
    const other = await http.get('/api/v1/dispatch/board').set(auth(otherDispatcher)).expect(200);
    expect(other.body.unassigned).toHaveLength(0);
    expect(other.body.couriers).toHaveLength(0);
    await http
      .post('/api/v1/dispatch/assign')
      .set(auth(otherDispatcher))
      .send({ shipmentIds: [a], courierId })
      .expect(404);
    await http
      .post('/api/v1/dispatch/assign')
      .set(auth(courierToken))
      .send({ shipmentIds: [a], courierId })
      .expect(403);
  });

  it('starts a demo drive only when the GPS simulator is enabled', async () => {
    const a = await parcel('Alice', 45.76, 4.84);
    const { body } = await http
      .post('/api/v1/dispatch/assign')
      .set(auth(dispatcher))
      .send({ shipmentIds: [a], courierId })
      .expect(200);
    const config = ctx.app.get(ConfigService);
    const previous = config.get<string>('GPS_SIMULATOR_ENABLED');
    try {
      config.set('GPS_SIMULATOR_ENABLED', 'false');
      const off = await http
        .post(`/api/v1/dispatch/tours/${body.tourId}/demo`)
        .set(auth(dispatcher))
        .send({})
        .expect(403);
      expect(off.body.errorCode).toBe('SIMULATOR_DISABLED');

      config.set('GPS_SIMULATOR_ENABLED', 'true');
      const on = await http
        .post(`/api/v1/dispatch/tours/${body.tourId}/demo`)
        .set(auth(dispatcher))
        .send({ speedKmh: 50 })
        .expect(200);
      expect(on.body).toMatchObject({ running: true, cruiseKmh: 50 });
      await http
        .delete(`/api/v1/dispatch/tours/${body.tourId}/demo`)
        .set(auth(dispatcher))
        .expect(200);

      const s = await ctx.prisma.shipment.findUniqueOrThrow({ where: { id: a } });
      expect(s.status).toBe('OUT_FOR_DELIVERY');
      const event = await ctx.prisma.shipmentEvent.findFirst({
        where: { shipmentId: a, toStatus: 'OUT_FOR_DELIVERY' },
      });
      expect(event).toMatchObject({ source: 'SYSTEM' });
      expect(event?.metadata).toMatchObject({ simulated: true });
    } finally {
      config.set('GPS_SIMULATOR_ENABLED', previous);
    }
  });
});
