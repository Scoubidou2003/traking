import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * During the migration the Prisma schema exists twice (backend/ and here)
 * over one database: they must never drift apart.
 */
const backendSchema = resolve(__dirname, '../../../../../backend/prisma/schema.prisma');
const ownSchema = resolve(__dirname, '../../../../prisma/schema.prisma');

(existsSync(backendSchema) ? it : it.skip)('is identical to the NestJS backend schema', () => {
  expect(readFileSync(ownSchema, 'utf8')).toBe(readFileSync(backendSchema, 'utf8'));
});
