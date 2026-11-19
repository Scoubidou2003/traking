/**
 * Prepares the TEST database for the smoke run: wipes it, seeds roles and
 * permissions, and creates one organization (owner, dispatcher, courier) with
 * a known password. Usage: npx tsx test/smoke/setup.ts
 */
import '../e2e/setup-env';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { resetData } from '../e2e/utils/db';
import { seedRbac } from '../e2e/utils/seed-rbac';
import { createAccount, STRONG_PASSWORD } from '../e2e/utils/auth';

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg(new Pool({ connectionString: process.env.DATABASE_URL })) });
  await resetData(prisma);
  await seedRbac(prisma);
  const tenant = await prisma.tenant.create({ data: { name: 'Smoke Express', slug: 'smoke' } });
  const agency = await prisma.agency.create({
    data: { tenantId: tenant.id, name: 'Hub', code: 'HUB-1', city: 'Lyon', countryCode: 'FR' },
  });
  for (const [email, roleName] of [
    ['owner@smoke.test', 'ORGANIZATION_OWNER'],
    ['dispatch@smoke.test', 'DISPATCHER'],
    ['courier@smoke.test', 'COURIER'],
  ] as const) {
    const user = await createAccount(prisma, { email, roleName, tenantId: tenant.id, firstName: 'Smoke', lastName: roleName });
    if (roleName === 'COURIER') {
      await prisma.courierProfile.create({ data: { tenantId: tenant.id, userId: user.id, displayName: 'Smoke Courier' } });
    }
  }
  console.log(JSON.stringify({ agencyId: agency.id, password: STRONG_PASSWORD }));
  await prisma.$disconnect();
}

void main();
