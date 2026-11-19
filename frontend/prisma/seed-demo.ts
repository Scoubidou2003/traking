/**
 * DEMO DATA — development only.
 * -----------------------------
 * `npm run db:seed:demo` creates a fictitious delivery company with members,
 * agencies, shippers, parcels at various stages and a tour planned for today,
 * so every screen can be tried end to end. It refuses to run when
 * NODE_ENV/APP_ENV is production, and is idempotent (re-running only resets the
 * demo company's passwords).
 *
 * All names, addresses and phone numbers below are invented.
 */
import {
  EventSource,
  PrismaClient,
  ShipmentEventType,
  ShipmentStatus,
  TourStatus,
  UserType,
} from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import { generateTrackingNumber } from '../src/server/modules/shipments/tracking-number.util';
import { generateInitialPassword } from '../src/server/common/constants/default-admins';

// Same precedence as Next.js: .env.local wins over .env.
dotenv.config({ path: ['.env.local', '.env'] });

if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production') {
  console.error('seed-demo refuses to run in production.');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg(new Pool({ connectionString: process.env.DATABASE_URL })),
});

// No password in the source: DEMO_PASSWORD from the environment, or a random
// one printed at the end of the run.
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || generateInitialPassword();
const SLUG = 'demo-express';

/** Online booking open on the demo company, so the public site has offers. */
const DEMO_SETTINGS = {
  publicBooking: {
    enabled: true,
    servedCountries: ['FR', 'BE', 'CM'],
    standardDays: 3,
    expressDays: 1,
    base: 4.9,
    perKg: 1.2,
    expressMultiplier: 1.8,
    relayDiscountPct: 15,
    maxWeightKg: 30,
  },
};

const PEOPLE = [
  {
    email: 'owner@demo-express.test',
    first: 'Sophie',
    last: 'Laurent',
    role: 'ORGANIZATION_OWNER',
  },
  { email: 'dispatch@demo-express.test', first: 'Karim', last: 'Benali', role: 'DISPATCHER' },
  { email: 'support@demo-express.test', first: 'Julie', last: 'Moreau', role: 'CUSTOMER_SUPPORT' },
  { email: 'courier1@demo-express.test', first: 'Yann', last: 'Mbarga', role: 'COURIER' },
  { email: 'courier2@demo-express.test', first: 'Léa', last: 'Fontaine', role: 'COURIER' },
];

const RECIPIENTS = [
  {
    name: 'Claire Martin',
    city: 'Lyon',
    addressLine1: '12 rue des Lilas',
    postalCode: '69003',
    lat: 45.7597,
    lng: 4.8588,
  },
  {
    name: 'Hugo Petit',
    city: 'Lyon',
    addressLine1: '4 place Bellecour',
    postalCode: '69002',
    lat: 45.7578,
    lng: 4.832,
  },
  {
    name: 'Amina Diallo',
    city: 'Villeurbanne',
    addressLine1: '88 cours Émile Zola',
    postalCode: '69100',
    lat: 45.7693,
    lng: 4.8796,
  },
  {
    name: 'Lucas Bernard',
    city: 'Lyon',
    addressLine1: '23 quai Saint-Antoine',
    postalCode: '69002',
    lat: 45.7629,
    lng: 4.8297,
  },
  {
    name: 'Nadia Rousseau',
    city: 'Caluire-et-Cuire',
    addressLine1: '7 montée des Soldats',
    postalCode: '69300',
    lat: 45.7955,
    lng: 4.8462,
  },
  {
    name: 'Thomas Girard',
    city: 'Paris',
    addressLine1: '15 rue de Rivoli',
    postalCode: '75004',
    lat: 48.8559,
    lng: 2.3589,
  },
  {
    name: 'Inès Lefèvre',
    city: 'Paris',
    addressLine1: '2 avenue de l’Opéra',
    postalCode: '75001',
    lat: 48.8635,
    lng: 2.3355,
  },
  {
    name: 'Marc Dubois',
    city: 'Lyon',
    addressLine1: '40 rue de la République',
    postalCode: '69002',
    lat: 45.7634,
    lng: 4.8357,
  },
];

/** Status path each demo parcel has already walked. */
const JOURNEYS: ShipmentStatus[][] = [
  [
    'CREATED',
    'PICKED_UP',
    'AT_ORIGIN_HUB',
    'IN_TRANSIT',
    'AT_DESTINATION_HUB',
    'ASSIGNED_TO_COURIER',
  ],
  [
    'CREATED',
    'PICKED_UP',
    'AT_ORIGIN_HUB',
    'IN_TRANSIT',
    'AT_DESTINATION_HUB',
    'ASSIGNED_TO_COURIER',
  ],
  [
    'CREATED',
    'PICKED_UP',
    'AT_ORIGIN_HUB',
    'IN_TRANSIT',
    'AT_DESTINATION_HUB',
    'ASSIGNED_TO_COURIER',
  ],
  ['CREATED', 'PICKED_UP', 'AT_ORIGIN_HUB', 'IN_TRANSIT', 'AT_DESTINATION_HUB'],
  ['CREATED', 'PICKED_UP', 'AT_ORIGIN_HUB'],
  ['CREATED', 'PICKED_UP', 'AT_ORIGIN_HUB', 'IN_TRANSIT'],
  ['CREATED'],
  ['CREATED', 'PICKUP_PENDING'],
] as ShipmentStatus[][];

async function main() {
  const existing = await prisma.tenant.findUnique({ where: { slug: SLUG } });
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  if (existing) {
    await prisma.tenant.update({ where: { id: existing.id }, data: { settings: DEMO_SETTINGS } });
    await prisma.user.updateMany({
      where: { tenantId: existing.id },
      data: {
        password: hash,
        mustChangePassword: false,
        lockedUntil: null,
        failedLoginAttempts: 0,
      },
    });
    console.log(`Demo company already present — passwords reset to "${DEMO_PASSWORD}".`);
    return;
  }

  const tenant = await prisma.tenant.create({
    data: {
      name: 'Démo Express',
      slug: SLUG,
      countryCode: 'FR',
      timezone: 'Europe/Paris',
      defaultCurrency: 'EUR',
      settings: DEMO_SETTINGS,
    },
  });
  const [paris, lyon] = await Promise.all([
    prisma.agency.create({
      data: {
        tenantId: tenant.id,
        name: 'Paris Nord',
        code: 'PAR-01',
        city: 'Paris',
        postalCode: '75018',
        countryCode: 'FR',
        addressLine1: '10 rue Ordener',
        latitude: 48.8915,
        longitude: 2.3488,
      },
    }),
    prisma.agency.create({
      data: {
        tenantId: tenant.id,
        name: 'Lyon Gerland',
        code: 'LYS-01',
        city: 'Lyon',
        postalCode: '69007',
        countryCode: 'FR',
        addressLine1: '5 avenue Tony Garnier',
        latitude: 45.7316,
        longitude: 4.8296,
      },
    }),
  ]);

  const couriers: string[] = [];
  for (const p of PEOPLE) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: p.role } });
    const user = await prisma.user.create({
      data: {
        email: p.email,
        password: hash,
        type: UserType.MEMBER,
        tenantId: tenant.id,
        isEmailVerified: true,
        emailVerifiedAt: new Date(),
        profile: { create: { firstName: p.first, lastName: p.last } },
        userRoles: { create: { roleId: role.id } },
      },
    });
    if (p.role === 'COURIER') {
      const c = await prisma.courierProfile.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          displayName: `${p.first} ${p.last}`,
          phone: '+33600000000',
          vehicleType: 'Utilitaire',
          agencyId: lyon.id,
        },
      });
      couriers.push(c.id);
    }
  }

  const shipper = await prisma.customer.create({
    data: {
      tenantId: tenant.id,
      name: 'Service expéditions',
      companyName: 'Boutique Lumière (démo)',
      countryCode: 'FR',
      city: 'Paris',
      reference: 'CLI-0001',
      email: 'expeditions@boutique-lumiere.test',
    },
  });

  const tour = await prisma.tour.create({
    data: {
      tenantId: tenant.id,
      code: `T-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-DEMO`,
      courierId: couriers[0],
      agencyId: lyon.id,
      plannedDate: new Date(new Date().toISOString().slice(0, 10)),
      status: TourStatus.PLANNED,
      notes: 'Tournée de démonstration — Lyon centre.',
    },
  });

  const now = Date.now();
  for (const [i, r] of RECIPIENTS.entries()) {
    const journey = JOURNEYS[i];
    const final = journey[journey.length - 1];
    const recipient = await prisma.recipient.create({
      data: {
        tenantId: tenant.id,
        name: r.name,
        addressLine1: r.addressLine1,
        city: r.city,
        postalCode: r.postalCode,
        countryCode: 'FR',
        phone: `+3361234${String(5600 + i)}`,
        latitude: r.lat,
        longitude: r.lng,
      },
    });
    const assigned = final === ShipmentStatus.ASSIGNED_TO_COURIER;
    const shipment = await prisma.shipment.create({
      data: {
        tenantId: tenant.id,
        trackingNumber: generateTrackingNumber('HXT'),
        customerId: shipper.id,
        recipientId: recipient.id,
        originAgencyId: paris.id,
        destinationAgencyId: r.city === 'Paris' ? paris.id : lyon.id,
        description: 'Colis de démonstration',
        weightGrams: 500 + i * 350,
        status: final,
        version: journey.length - 1,
        assignedCourierId: assigned ? couriers[0] : null,
        currentTourId: assigned ? tour.id : null,
        pickedUpAt: journey.includes(ShipmentStatus.PICKED_UP)
          ? new Date(now - 36 * 3600_000)
          : null,
        estimatedDeliveryAt: i % 3 === 0 ? new Date(now + 24 * 3600_000) : null,
        externalReference: `CMD-${1000 + i}`,
      },
    });
    for (const [step, status] of journey.entries()) {
      const hub =
        status === 'AT_ORIGIN_HUB' ? paris : status === 'AT_DESTINATION_HUB' ? lyon : null;
      await prisma.shipmentEvent.create({
        data: {
          tenantId: tenant.id,
          shipmentId: shipment.id,
          type: ShipmentEventType.STATUS_CHANGE,
          fromStatus: step === 0 ? null : journey[step - 1],
          toStatus: status,
          agencyId: hub?.id,
          city: hub?.city ?? (step === 0 ? 'Paris' : null),
          occurredAt: new Date(now - (48 - step * 6) * 3600_000),
          source: EventSource.SYSTEM,
          metadata: { demo: true },
        },
      });
    }
    if (assigned) {
      await prisma.tourStop.create({
        data: { tourId: tour.id, shipmentId: shipment.id, sequence: i + 1 },
      });
    }
  }

  console.log('Demo company "Démo Express" created.');
  console.log(`Password for every demo account: ${DEMO_PASSWORD}`);
  for (const p of PEOPLE) console.log(`  ${p.role.padEnd(20)} ${p.email}`);
}

main()
  .catch(err => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
