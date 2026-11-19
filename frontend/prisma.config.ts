import { defineConfig } from 'prisma/config';
import * as dotenv from 'dotenv';

// Same precedence as Next.js: .env.local wins over .env.
dotenv.config({ path: ['.env.local', '.env'] });

/**
 * Prisma for the full-stack app. During the NestJS → Next.js migration the
 * schema is a verbatim copy of backend/prisma/schema.prisma (checked by
 * src/server/db/__tests__/schema-sync.spec.ts) and the migrations stay in backend/prisma: one
 * history, one database. They move here when backend/ is removed.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: '../backend/prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
