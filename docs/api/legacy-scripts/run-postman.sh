#!/bin/bash
#
# Run the Postman/newman E2E collection against a locally-running server.
#
# Because a full run enrols 2FA and rotates the admin passwords, this script
# first resets the two admins (and any test artifacts) back to clean seed state,
# so the collection is fully repeatable. Just run:  ./scripts/run-postman.sh
#
# Requirements: the app must already be running (npm run start:dev) and Postgres
# reachable. Reads super-admin creds from .env; system-admin creds default below
# (override by exporting SYS_ADMIN_EMAIL / SYS_ADMIN_PASSWORD).
set -euo pipefail
cd "$(dirname "$0")/.."

# --- Load env -------------------------------------------------------------
export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | cut -d= -f2-)"
SUPER_EMAIL="$(grep -E '^INITIAL_SUPER_ADMIN_EMAIL=' .env | cut -d= -f2-)"
SUPER_PASSWORD="$(grep -E '^INITIAL_SUPER_ADMIN_PASSWORD=' .env | cut -d= -f2-)"
SYS_ADMIN_EMAIL="${SYS_ADMIN_EMAIL:-sysadmin.kaeyros2024@yopmail.com}"
SYS_ADMIN_PASSWORD="${SYS_ADMIN_PASSWORD:?Set SYS_ADMIN_PASSWORD (the platform admin password) before running}"
BASE_URL="${BASE_URL:-http://localhost:3000/api}"

# --- Server up? -----------------------------------------------------------
if ! curl -s -o /dev/null "${BASE_URL}/health"; then
  echo "❌ Server not reachable at ${BASE_URL}. Start it first:  npm run start:dev"
  exit 1
fi

echo "→ Resetting admins + test artifacts to clean seed state…"
SUPER_EMAIL="$SUPER_EMAIL" SYS_EMAIL="$SYS_ADMIN_EMAIL" npx ts-node -e '
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const p = new PrismaClient({ adapter: new PrismaPg(pool) });
  await p.role.deleteMany({ where: { name: { startsWith: "E2E_TEST_ROLE" } } });
  await p.permission.deleteMany({ where: { resource: { startsWith: "e2etest" } } });
  await p.user.deleteMany({ where: { email: { in: [process.env.SUPER_EMAIL!, process.env.SYS_EMAIL!] } } });
  await p.$disconnect(); await pool.end();
})();
'

echo "→ Re-seeding super-admin + system-admin…"
INITIAL_SYSTEM_ADMIN_EMAIL="$SYS_ADMIN_EMAIL" \
INITIAL_SYSTEM_ADMIN_PASSWORD="$SYS_ADMIN_PASSWORD" \
npm run db:seed >/dev/null
echo "  super-admin:  $SUPER_EMAIL"
echo "  system-admin: $SYS_ADMIN_EMAIL"

echo "→ Running newman…"
npx newman run postman/nestjs-starter.postman_collection.json \
  -e postman/local.postman_environment.json \
  --env-var "baseUrl=${BASE_URL}" \
  --env-var "adminEmail=${SUPER_EMAIL}" \
  --env-var "adminPassword=${SUPER_PASSWORD}" \
  --env-var "sysAdminEmail=${SYS_ADMIN_EMAIL}" \
  --env-var "sysAdminPassword=${SYS_ADMIN_PASSWORD}" \
  --working-dir . --delay-request 150
