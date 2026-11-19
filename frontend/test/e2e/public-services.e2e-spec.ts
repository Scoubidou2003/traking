import request from 'supertest';
import { TestContext, createTestApp } from './utils/app.factory';
import { createAccount, createSystemAdmin, loginAs, STRONG_PASSWORD } from './utils/auth';

/**
 * Public site services: customer sign-up, quotes, online booking, recipient
 * "manage my delivery", contact form and company inbox.
 */
describe('Public services (e2e)', () => {
  let ctx: TestContext;
  let http: ReturnType<typeof request>;
  let carrierId: string;
  let agencyId: string;
  let dispatcher: string;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const BOOKING = {
    enabled: true,
    servedCountries: ['FR', 'CM'],
    standardDays: 3,
    expressDays: 1,
    base: 5,
    perKg: 1,
    expressMultiplier: 2,
    relayDiscountPct: 10,
    maxWeightKg: 20,
  };

  async function customerToken(email: string) {
    const acc = await createAccount(ctx.prisma, { email });
    const role = await ctx.prisma.role.findUniqueOrThrow({ where: { name: 'CUSTOMER' } });
    await ctx.prisma.userRole.create({ data: { userId: acc.id, roleId: role.id } });
    return (await loginAs(ctx.app, email)).accessToken;
  }

  function book(token: string, extra: Record<string, unknown> = {}) {
    return http
      .post('/api/v1/me/bookings')
      .set(auth(token))
      .send({
        carrierId,
        service: 'STANDARD',
        fromCountry: 'FR',
        parcel: { weightKg: 2.4, description: 'Livres' },
        recipient: {
          name: 'Awa Ndiaye',
          phone: '+33612349876',
          addressLine1: '5 rue du Port',
          city: 'Lyon',
          postalCode: '69002',
          countryCode: 'FR',
        },
        dropoffAgencyId: agencyId,
        ...extra,
      });
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    http = request(ctx.app.getHttpServer());
  });
  afterAll(() => ctx.close());

  beforeEach(async () => {
    await ctx.reset();
    const tenant = await ctx.prisma.tenant.create({
      data: { name: 'Rapide', slug: 'rapide', settings: { publicBooking: BOOKING } },
    });
    await ctx.prisma.tenant.create({ data: { name: 'Fermé', slug: 'ferme' } });
    carrierId = tenant.id;
    agencyId = (
      await ctx.prisma.agency.create({
        data: { tenantId: tenant.id, name: 'Lyon', code: 'LYS', city: 'Lyon', countryCode: 'FR' },
      })
    ).id;
    const disp = await createAccount(ctx.prisma, {
      email: 'disp@rapide.test',
      tenantId: tenant.id,
    });
    const role = await ctx.prisma.role.findUniqueOrThrow({ where: { name: 'DISPATCHER' } });
    await ctx.prisma.userRole.create({ data: { userId: disp.id, roleId: role.id } });
    dispatcher = (await loginAs(ctx.app, disp.email)).accessToken;
  });

  it('signs customers up with the CUSTOMER role', async () => {
    await http
      .post('/api/v1/auth/register')
      .send({ email: 'new@client.test', password: STRONG_PASSWORD, firstName: 'Ana' })
      .expect(201);
    const user = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'new@client.test' },
      include: { userRoles: { include: { role: true } } },
    });
    expect(user.tenantId).toBeNull();
    expect(user.userRoles.map((r) => r.role.name)).toEqual(['CUSTOMER']);
  });

  it('quotes only carriers that opted in and serve the route', async () => {
    const res = await http
      .get('/api/v1/public/quote')
      .query({
        fromCountry: 'FR',
        toCountry: 'CM',
        weightKg: 1,
        lengthCm: 40,
        widthCm: 30,
        heightCm: 20,
      })
      .expect(200);
    // Volumetric 40×30×20/5000 = 4.8 kg > 1 kg real.
    expect(res.body.chargeableKg).toBe(4.8);
    expect(res.body.offers.map((o: { carrierName: string }) => o.carrierName)).toEqual(
      expect.arrayContaining(['Rapide']),
    );
    expect(res.body.offers.every((o: { carrierName: string }) => o.carrierName === 'Rapide')).toBe(
      true,
    );
    const standard = res.body.offers.find((o: { service: string }) => o.service === 'STANDARD');
    expect(standard.price).toBe(10); // 5 + 1 × 5 (rounded up to the half kg)
    const none = await http
      .get('/api/v1/public/quote')
      .query({ fromCountry: 'FR', toCountry: 'DE', weightKg: 1 })
      .expect(200);
    expect(none.body.offers).toHaveLength(0);
    // No carrier: the platform still gives an indicative, distance-based price.
    expect(none.body.distanceKm).toBeGreaterThan(800);
    expect(none.body.estimates).toHaveLength(3);
    expect(none.body.estimates.every((e: { price: number }) => e.price > 0)).toBe(true);
    // Served route: carrier offers only, no estimate.
    expect(res.body.estimates).toHaveLength(0);
  });

  it('books a parcel visible to the customer and the carrier, never to another customer', async () => {
    const alice = await customerToken('alice@client.test');
    const bob = await customerToken('bob@client.test');
    const res = await book(alice).expect(201);
    expect(res.body.status).toBe('CREATED');
    expect(res.body.bookingSource).toBe('ONLINE');
    expect(res.body.quotedPriceMinor).toBe(750); // 5 + 1 × 2.5
    const mine = await http.get('/api/v1/me/shipments').set(auth(alice)).expect(200);
    expect(mine.body).toHaveLength(1);
    await http.get(`/api/v1/me/shipments/${res.body.id}`).set(auth(bob)).expect(404);
    expect((await http.get('/api/v1/me/shipments').set(auth(bob)).expect(200)).body).toHaveLength(
      0,
    );
    const list = await http.get('/api/v1/shipments').set(auth(dispatcher)).expect(200);
    expect(list.body.data[0].bookingSource).toBe('ONLINE');
    // A customer cannot use staff routes.
    await http.get('/api/v1/shipments').set(auth(alice)).expect(403);
  });

  it('puts pickup bookings in PICKUP_PENDING and lets the customer cancel before collection', async () => {
    const alice = await customerToken('alice@client.test');
    const res = await book(alice, {
      dropoffAgencyId: undefined,
      pickup: { addressLine1: '1 rue A', city: 'Lyon', countryCode: 'FR', phone: '+33600000001' },
    }).expect(201);
    expect(res.body.status).toBe('PICKUP_PENDING');
    const cancelled = await http
      .post(`/api/v1/me/shipments/${res.body.id}/cancel`)
      .set(auth(alice))
      .expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
  });

  it('refuses closed carriers, unserved routes and overweight parcels', async () => {
    const alice = await customerToken('alice@client.test');
    const closed = await ctx.prisma.tenant.findUniqueOrThrow({ where: { slug: 'ferme' } });
    await book(alice, { carrierId: closed.id }).expect(404);
    const route = await book(alice, { fromCountry: 'DE' }).expect(422);
    expect(route.body.errorCode).toBe('ROUTE_NOT_SERVED');
    const heavy = await book(alice, { parcel: { weightKg: 50 } }).expect(422);
    expect(heavy.body.errorCode).toBe('TOO_HEAVY');
  });

  it('lets a verified recipient ask for a change, routed to the carrier inbox', async () => {
    const alice = await customerToken('alice@client.test');
    const { body: s } = await book(alice).expect(201);
    const base = `/api/v1/tracking/${s.trackingNumber}/recipient`;
    await http.post(`${base}/verify`).send({ code: '0000' }).expect(422);
    const ok = await http.post(`${base}/verify`).send({ code: '9876' }).expect(200);
    expect(ok.body.token).toEqual(expect.any(String));
    // The postal code is guessable from the city: refused when a phone is on file.
    await http.post(`${base}/verify`).send({ code: '69002' }).expect(422);

    await http
      .post(`${base}/requests`)
      .send({ token: 'forged.token', type: 'INSTRUCTIONS', instructions: 'x' })
      .expect(401);
    const options = await http.get(`${base}/options`).query({ token: ok.body.token }).expect(200);
    expect(options.body.recipient).toEqual({ name: 'Awa Ndiaye', city: 'Lyon' });
    expect(JSON.stringify(options.body)).not.toContain('612349876');

    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await http
      .post(`${base}/requests`)
      .send({ token: ok.body.token, type: 'RESCHEDULE', requestedDate: tomorrow })
      .expect(201);
    await http
      .post(`${base}/requests`)
      .send({ token: ok.body.token, type: 'INSTRUCTIONS', instructions: 'Code 1234B' })
      .expect(201);
    const inbox = await http.get('/api/v1/requests').set(auth(dispatcher)).expect(200);
    expect(inbox.body.deliveryRequests).toHaveLength(2);
    const detail = await http.get(`/api/v1/shipments/${s.id}`).set(auth(dispatcher)).expect(200);
    expect(detail.body.deliveryInstructions).toContain('Code 1234B');

    await http
      .patch(`/api/v1/requests/delivery/${inbox.body.deliveryRequests[0].id}`)
      .set(auth(dispatcher))
      .send({ status: 'HANDLED' })
      .expect(200);
  });

  it('routes a claim to the carrier and a business request to the platform', async () => {
    const alice = await customerToken('alice@client.test');
    const { body: s } = await book(alice).expect(201);
    const claim = await http
      .post('/api/v1/public/contact')
      .send({
        kind: 'CLAIM',
        name: 'Awa',
        email: 'awa@test.fr',
        trackingNumber: s.trackingNumber,
        subject: 'Colis abîmé',
        message: 'Le carton est déchiré.',
      })
      .expect(201);
    expect(claim.body.reference).toHaveLength(8);
    const business = {
      kind: 'BUSINESS',
      name: 'Max',
      email: 'max@co.fr',
      company: 'Co',
      subject: 'Compte',
      message: 'Bonjour',
    };
    // A business request says who to call back.
    await http.post('/api/v1/public/contact').send(business).expect(400);
    await http
      .post('/api/v1/public/contact')
      .send({ ...business, phone: '+33612345678' })
      .expect(201);
    const inbox = await http.get('/api/v1/requests').set(auth(dispatcher)).expect(200);
    expect(inbox.body.messages.map((m: { kind: string }) => m.kind)).toEqual(['CLAIM']);
  });

  it('turns an approved business request into an organization owned by the requester', async () => {
    const sys = await createSystemAdmin(ctx.prisma, 'root@platform.test');
    const { accessToken: root } = await loginAs(ctx.app, sys.email);
    const ask = (email: string, phone: string) =>
      http
        .post('/api/v1/public/contact')
        .send({
          kind: 'BUSINESS',
          name: 'Nina Kamga',
          email,
          phone,
          company: 'Nina Transports',
          subject: 'Compte',
          message: 'Nous livrons à Douala.',
        })
        .expect(201);
    const org = (slug: string) => ({
      name: `Org ${slug}`,
      slug,
      countryCode: 'CM',
      timezone: 'Africa/Douala',
      defaultLocale: 'fr',
      defaultCurrency: 'XAF',
    });
    const inbox = async () =>
      (
        await http
          .get('/api/v1/platform/requests')
          .query({ kind: 'BUSINESS' })
          .set(auth(root))
          .expect(200)
      ).body as Array<{ id: string; email: string; account: Record<string, unknown> | null }>;

    // 1. An individual customer account (known by its email) is converted in place.
    const nina = await customerToken('nina@client.test');
    await ask('nina@client.test', '+237699000111');
    // 2. Nobody behind this email, but the phone is the one of an existing account.
    const alice = await createAccount(ctx.prisma, { email: 'alice@client.test' });
    await ctx.prisma.profile.update({
      where: { userId: alice.id },
      data: { phone: '+237 6 99 00 02 22' },
    });
    await ask('new@nina.test', '+237699000222');
    // 3. A member of a company cannot be moved to another one.
    await ask('disp@rapide.test', '+237699000333');

    const pending = await inbox();
    const byEmail = (e: string) => pending.find((r) => r.email === e)!;
    expect(byEmail('nina@client.test').account).toMatchObject({
      matchedBy: 'EMAIL',
      kind: 'INDIVIDUAL',
      roles: ['CUSTOMER'],
    });
    expect(byEmail('new@nina.test').account).toMatchObject({
      matchedBy: 'PHONE',
      email: 'alice@client.test',
    });
    expect(byEmail('disp@rapide.test').account).toMatchObject({
      kind: 'ORGANIZATION_MEMBER',
    });

    const approve = (id: string, body: object) =>
      http.post(`/api/v1/platform/requests/${id}/approve`).set(auth(root)).send(body);

    const converted = await approve(byEmail('nina@client.test').id, org('nina-a')).expect(201);
    expect(converted.body.owner).toMatchObject({ converted: true, temporaryPassword: null });
    expect(converted.body.emailSent).toBe(true);
    // Same login and password, now the owner; the old individual session is closed.
    const again = await loginAs(ctx.app, 'nina@client.test');
    expect(again.body.user.roles).toEqual(['ORGANIZATION_OWNER']);
    await http.get('/api/v1/me/shipments').set(auth(nina)).expect(403);
    const profile = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'nina@client.test' },
      include: { profile: true },
    });
    expect(profile.tenantId).toBe(converted.body.organization.id);
    expect(profile.profile?.phone).toBe('+237699000111');

    // The phone match is a hint only: a new owner account is opened for the request email.
    const created = await approve(byEmail('new@nina.test').id, org('nina-b')).expect(201);
    expect(created.body.owner).toMatchObject({ converted: false, email: 'new@nina.test' });
    expect(created.body.owner.temporaryPassword).toEqual(expect.any(String));
    const mail = ctx.email.sent.find((m) => m.to === 'new@nina.test')!;
    expect(mail.payload).toMatchObject({
      organization: 'Org nina-b',
      temporaryPassword: created.body.owner.temporaryPassword,
    });

    const refused = await approve(byEmail('disp@rapide.test').id, org('nina-c')).expect(409);
    expect(refused.body.message).toContain('Rapide');
    expect(await ctx.prisma.tenant.findUnique({ where: { slug: 'nina-c' } })).toBeNull();

    // Handled requests leave the pending list; approving twice is refused.
    expect((await inbox()).map((r) => r.email)).toEqual(['disp@rapide.test']);
    await approve(byEmail('nina@client.test').id, org('nina-d')).expect(409);
  });

  it('shows the live delivery while out for delivery, with the recipient check if required', async () => {
    const alice = await customerToken('alice@client.test');
    const { body: s } = await book(alice).expect(201);
    const base = `/api/v1/tracking/${s.trackingNumber}/recipient`;
    const { body: v } = await http.post(`${base}/verify`).send({ code: '9876' }).expect(200);

    // Default: the tracking number is enough; a bad token is still refused.
    await http.get(`${base}/live`).query({ token: 'bad.token' }).expect(401);
    const open = await http.get(`${base}/live`).expect(200);
    expect(open.body).toMatchObject({ available: false, reason: 'NOT_OUT_FOR_DELIVERY' });
    expect(open.body.journey).toMatchObject({ stage: expect.any(String) });

    // The carrier can require the check.
    const tenant = await ctx.prisma.tenant.findUniqueOrThrow({ where: { id: carrierId } });
    await ctx.prisma.tenant.update({
      where: { id: carrierId },
      data: {
        settings: {
          ...(tenant.settings as Record<string, unknown>),
          liveTrackingRequiresCode: true,
        },
      },
    });
    const locked = await http.get(`${base}/live`).expect(401);
    expect(locked.body.errorCode).toBe('VERIFICATION_REQUIRED');
    const before = await http.get(`${base}/live`).query({ token: v.token }).expect(200);
    expect(before.body).toMatchObject({ available: false, reason: 'NOT_OUT_FOR_DELIVERY' });

    // Put the parcel on a started tour with two fixes at the same place 4 min apart.
    const user = await createAccount(ctx.prisma, { email: 'c@rapide.test', tenantId: carrierId });
    const courier = await ctx.prisma.courierProfile.create({
      data: { tenantId: carrierId, userId: user.id, displayName: 'Jean Livreur' },
    });
    const tour = await ctx.prisma.tour.create({
      data: {
        tenantId: carrierId,
        code: 'T-LIVE',
        courierId: courier.id,
        plannedDate: new Date(),
        status: 'IN_PROGRESS',
        trackingActive: true,
        startedAt: new Date(Date.now() - 30 * 60_000),
      },
    });
    await ctx.prisma.tourStop.create({ data: { tourId: tour.id, shipmentId: s.id, sequence: 2 } });
    await ctx.prisma.shipment.update({
      where: { id: s.id },
      data: { status: 'OUT_FOR_DELIVERY', currentTourId: tour.id, assignedCourierId: courier.id },
    });
    const at = (minAgo: number) => new Date(Date.now() - minAgo * 60_000);
    await ctx.prisma.courierLocation.createMany({
      data: [
        {
          tenantId: carrierId,
          courierId: courier.id,
          tourId: tour.id,
          latitude: 45.7,
          longitude: 4.8,
          capturedAt: at(10),
        },
        {
          tenantId: carrierId,
          courierId: courier.id,
          tourId: tour.id,
          latitude: 45.76,
          longitude: 4.84,
          capturedAt: at(4),
        },
        {
          tenantId: carrierId,
          courierId: courier.id,
          tourId: tour.id,
          latitude: 45.7601,
          longitude: 4.8401,
          capturedAt: at(1),
        },
      ],
    });

    const live = await http.get(`${base}/live`).query({ token: v.token }).expect(200);
    expect(live.body).toMatchObject({ available: true, motion: 'STOPPED', stopsBefore: 0 });
    expect(live.body.position.latitude).toBeCloseTo(45.7601);
    expect(live.body.trail).toHaveLength(3);
    expect(live.body.stoppedForSeconds).toBeGreaterThanOrEqual(200);
    expect(JSON.stringify(live.body)).not.toContain('Jean');

    // A busy hour holds more fixes than the cap: the live position is still the newest.
    await ctx.prisma.courierLocation.createMany({
      data: Array.from({ length: 510 }, (_, i) => ({
        tenantId: carrierId,
        courierId: courier.id,
        tourId: tour.id,
        latitude: 45.5 + i * 0.0001,
        longitude: 4.6,
        capturedAt: new Date(Date.now() - (25 - i * 0.04) * 60_000),
      })),
    });
    const busy = await http.get(`${base}/live`).query({ token: v.token }).expect(200);
    expect(busy.body.position.latitude).toBeCloseTo(45.7601);
    expect(busy.body.trail).toHaveLength(500);

    // Without the recipient check (the default), exact places stay private: the
    // home is blurred and the trail starts after the courier's last delivery.
    await ctx.prisma.tenant.update({
      where: { id: carrierId },
      data: { settings: { ...(tenant.settings as Record<string, unknown>) } },
    });
    const parcel = await ctx.prisma.shipment.findUniqueOrThrow({ where: { id: s.id } });
    await ctx.prisma.recipient.update({
      where: { id: parcel.recipientId },
      data: { latitude: 45.764321, longitude: 4.835678 },
    });
    const other = await book(alice).expect(201);
    await ctx.prisma.tourStop.create({
      data: {
        tourId: tour.id,
        shipmentId: other.body.id,
        sequence: 1,
        status: 'DELIVERED',
        completedAt: at(2),
      },
    });
    const anon = await http.get(`${base}/live`).expect(200);
    expect(anon.body.available).toBe(true);
    expect(anon.body.destination).toMatchObject({ approximate: true });
    expect(anon.body.destination.latitude).not.toBeCloseTo(45.764321, 4);
    expect(anon.body.trail).toHaveLength(1); // only the fix after the last delivery
    const exact = await http.get(`${base}/live`).query({ token: v.token }).expect(200);
    expect(exact.body.destination).toEqual({ latitude: 45.764321, longitude: 4.835678 });
    expect(exact.body.trail.length).toBeGreaterThan(1);
  });

  it('lists the points of bookable carriers only', async () => {
    const res = await http.get('/api/v1/public/points').query({ q: 'lyo' }).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ name: 'Lyon', carrierName: 'Rapide' });
  });
});
