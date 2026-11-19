-- AuditLog.action moves from a Postgres enum to a plain string so a new module
-- can record an action without a schema migration.
--
-- The USING cast preserves every existing row verbatim: 'LOGIN' the enum label
-- becomes 'LOGIN' the string, so no historical entry changes meaning and no
-- backfill is needed.
ALTER TABLE "audit_logs"
  ALTER COLUMN "action" TYPE TEXT USING "action"::TEXT;

-- The enum type is now unreferenced.
DROP TYPE IF EXISTS "AuditAction";

-- Filtering by action is now a string comparison rather than an enum one.
CREATE INDEX IF NOT EXISTS "audit_logs_action_idx_text" ON "audit_logs"("action");
