-- Denormalised, human-readable snapshots for audit rows. The *Id columns stay
-- the source of truth; these capture the name/label AT THE TIME of the action
-- so the trail stays readable even after the referenced row changes or is deleted.
-- Data-preserving: nullable columns, existing rows keep NULL.
ALTER TABLE "audit_logs" ADD COLUMN "actorName" TEXT;
ALTER TABLE "audit_logs" ADD COLUMN "tenantName" TEXT;
ALTER TABLE "audit_logs" ADD COLUMN "resourceName" TEXT;
