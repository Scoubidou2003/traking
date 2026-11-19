-- Authority model: replace users.kind (AccountKind USER/ADMIN/SUPER_ADMIN) with
-- a coarse users.type (UserType SYSTEM/MEMBER); add Role.rank for the hierarchy.
-- Fine-grained authority now comes from roles/permissions + rank.

-- Role hierarchy rank -------------------------------------------------------
ALTER TABLE "roles" ADD COLUMN "rank" INTEGER NOT NULL DEFAULT 0;

-- New coarse enum -----------------------------------------------------------
CREATE TYPE "UserType" AS ENUM ('SYSTEM', 'MEMBER');

-- Views depend on users.kind — drop before altering the column --------------
DROP VIEW IF EXISTS "public_users";
DROP VIEW IF EXISTS "admin_directory";

-- Swap kind → type. All existing users become MEMBER (application plane);
-- their admin/super-admin authority is retained through their role grants.
-- SYSTEM operators are provisioned separately by the seed.
ALTER TABLE "users" ADD COLUMN "type" "UserType" NOT NULL DEFAULT 'MEMBER';
DROP INDEX "users_kind_idx";
ALTER TABLE "users" DROP COLUMN "kind";
DROP TYPE "AccountKind";
CREATE INDEX "users_type_idx" ON "users"("type");

-- Recreate views against type + role rank -----------------------------------
CREATE VIEW "public_users" AS
  SELECT u."id",
         u."email",
         u."isActive",
         p."firstName",
         p."lastName",
         p."avatar",
         p."bio",
         u."createdAt"
    FROM "users" u
    JOIN "user_profiles" p ON p."userId" = u."id"
   WHERE u."type" = 'MEMBER'
     AND u."isActive" = true
     AND u."deletedAt" IS NULL;

CREATE VIEW "admin_directory" AS
  SELECT DISTINCT u."id",
         u."email",
         u."type",
         u."isActive",
         u."lastLoginAt",
         p."firstName",
         p."lastName"
    FROM "users" u
    JOIN "user_profiles" p ON p."userId" = u."id"
    LEFT JOIN "user_roles" ur ON ur."userId" = u."id"
    LEFT JOIN "roles" r ON r."id" = ur."roleId"
   WHERE u."deletedAt" IS NULL
     AND (u."type" = 'SYSTEM' OR r."rank" >= 60);
