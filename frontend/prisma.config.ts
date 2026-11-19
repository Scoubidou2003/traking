import { defineConfig } from 'prisma/config';
import * as dotenv from 'dotenv';

// Same precedence as Next.js: .env.local wins over .env.
dotenv.config({ path: ['.env.local', '.env'] });

/** Prisma: schema, migrations (unchanged history) and seed of the app. */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
