-- Classic RBAC rename: accounts→users, profiles→user_profiles,
-- account_roles→user_roles, accountId→userId, actorAccountId→actorUserId.
-- Data-preserving (ALTER ... RENAME). Views are dropped first and recreated last.

-- Drop dependent views ------------------------------------------------------
DROP VIEW IF EXISTS "public_users";
DROP VIEW IF EXISTS "admin_directory";

-- Rename tables -------------------------------------------------------------
ALTER TABLE "accounts" RENAME TO "users";
ALTER TABLE "profiles" RENAME TO "user_profiles";
ALTER TABLE "account_roles" RENAME TO "user_roles";

-- Rename FK columns accountId → userId --------------------------------------
ALTER TABLE "user_profiles" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "user_roles" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "refresh_tokens" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "password_resets" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "email_verifications" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "login_otps" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "files" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "feature_flag_overrides" RENAME COLUMN "accountId" TO "userId";
ALTER TABLE "audit_logs" RENAME COLUMN "actorAccountId" TO "actorUserId";

-- Rename primary key constraints --------------------------------------------
ALTER TABLE "users" RENAME CONSTRAINT "accounts_pkey" TO "users_pkey";
ALTER TABLE "user_profiles" RENAME CONSTRAINT "profiles_pkey" TO "user_profiles_pkey";
ALTER TABLE "user_roles" RENAME CONSTRAINT "account_roles_pkey" TO "user_roles_pkey";

-- Rename indexes ------------------------------------------------------------
ALTER INDEX "accounts_email_key" RENAME TO "users_email_key";
ALTER INDEX "accounts_email_idx" RENAME TO "users_email_idx";
ALTER INDEX "accounts_kind_idx" RENAME TO "users_kind_idx";
ALTER INDEX "accounts_isActive_idx" RENAME TO "users_isActive_idx";
ALTER INDEX "accounts_deletedAt_idx" RENAME TO "users_deletedAt_idx";

ALTER INDEX "profiles_accountId_key" RENAME TO "user_profiles_userId_key";

ALTER INDEX "account_roles_accountId_roleId_key" RENAME TO "user_roles_userId_roleId_key";
ALTER INDEX "account_roles_accountId_idx" RENAME TO "user_roles_userId_idx";
ALTER INDEX "account_roles_roleId_idx" RENAME TO "user_roles_roleId_idx";

ALTER INDEX "refresh_tokens_accountId_idx" RENAME TO "refresh_tokens_userId_idx";
ALTER INDEX "password_resets_accountId_idx" RENAME TO "password_resets_userId_idx";
ALTER INDEX "email_verifications_accountId_idx" RENAME TO "email_verifications_userId_idx";
ALTER INDEX "login_otps_accountId_idx" RENAME TO "login_otps_userId_idx";
ALTER INDEX "files_accountId_idx" RENAME TO "files_userId_idx";
ALTER INDEX "feature_flag_overrides_accountId_idx" RENAME TO "feature_flag_overrides_userId_idx";
ALTER INDEX "feature_flag_overrides_flagId_accountId_key" RENAME TO "feature_flag_overrides_flagId_userId_key";
ALTER INDEX "audit_logs_actorAccountId_idx" RENAME TO "audit_logs_actorUserId_idx";

-- Rename foreign-key constraints --------------------------------------------
ALTER TABLE "user_profiles" RENAME CONSTRAINT "profiles_accountId_fkey" TO "user_profiles_userId_fkey";
ALTER TABLE "user_roles" RENAME CONSTRAINT "account_roles_accountId_fkey" TO "user_roles_userId_fkey";
ALTER TABLE "user_roles" RENAME CONSTRAINT "account_roles_roleId_fkey" TO "user_roles_roleId_fkey";
ALTER TABLE "refresh_tokens" RENAME CONSTRAINT "refresh_tokens_accountId_fkey" TO "refresh_tokens_userId_fkey";
ALTER TABLE "password_resets" RENAME CONSTRAINT "password_resets_accountId_fkey" TO "password_resets_userId_fkey";
ALTER TABLE "email_verifications" RENAME CONSTRAINT "email_verifications_accountId_fkey" TO "email_verifications_userId_fkey";
ALTER TABLE "login_otps" RENAME CONSTRAINT "login_otps_accountId_fkey" TO "login_otps_userId_fkey";
ALTER TABLE "files" RENAME CONSTRAINT "files_accountId_fkey" TO "files_userId_fkey";
ALTER TABLE "feature_flag_overrides" RENAME CONSTRAINT "feature_flag_overrides_accountId_fkey" TO "feature_flag_overrides_userId_fkey";
ALTER TABLE "audit_logs" RENAME CONSTRAINT "audit_logs_actorAccountId_fkey" TO "audit_logs_actorUserId_fkey";

-- Recreate views against the renamed tables/columns -------------------------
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
   WHERE u."kind" = 'USER'
     AND u."isActive" = true
     AND u."deletedAt" IS NULL;

CREATE VIEW "admin_directory" AS
  SELECT u."id",
         u."email",
         u."kind",
         u."isActive",
         u."lastLoginAt",
         p."firstName",
         p."lastName"
    FROM "users" u
    JOIN "user_profiles" p ON p."userId" = u."id"
   WHERE u."kind" IN ('ADMIN', 'SUPER_ADMIN')
     AND u."deletedAt" IS NULL;
