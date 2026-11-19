-- TOTP 2FA columns on users. Secret is AES-256-GCM encrypted at rest.
ALTER TABLE "users" ADD COLUMN "mfaSecret" TEXT;
ALTER TABLE "users" ADD COLUMN "mfaEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "mfaEnrolledAt" TIMESTAMP(3);
