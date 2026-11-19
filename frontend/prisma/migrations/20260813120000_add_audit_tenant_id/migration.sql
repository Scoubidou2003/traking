-- Add tenant scoping to audit logs (multitenant filtering).
-- Data-preserving: nullable column; existing rows keep tenantId = NULL
-- (platform-level / pre-tenant history).
ALTER TABLE "audit_logs" ADD COLUMN "tenantId" TEXT;

-- FK to tenants. SET NULL on delete so audit history survives a tenant purge
-- (mirrors the actorUserId FK). Tenants are normally soft-deleted anyway.
ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "audit_logs_tenantId_idx" ON "audit_logs"("tenantId");
