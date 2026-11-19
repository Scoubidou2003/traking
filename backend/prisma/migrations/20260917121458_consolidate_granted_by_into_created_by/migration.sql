-- UserRole.grantedBy duplicated the new uniform createdBy column.
-- Carry the existing attribution over before dropping it, so no grant loses
-- its actor.
UPDATE "user_roles"
SET "createdBy" = "grantedBy"
WHERE "createdBy" IS NULL AND "grantedBy" IS NOT NULL;

ALTER TABLE "user_roles" DROP COLUMN "grantedBy";
