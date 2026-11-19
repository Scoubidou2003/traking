-- Email-based 2FA as the default method, authenticator apps (TOTP) as opt-in.
CREATE TYPE "MfaMethod" AS ENUM ('EMAIL', 'TOTP');
CREATE TYPE "MfaCodePurpose" AS ENUM ('LOGIN', 'STEP_UP');

ALTER TABLE "users" ADD COLUMN "mfaMethod" "MfaMethod" NOT NULL DEFAULT 'EMAIL';

-- Accounts that already confirmed an authenticator keep using it.
UPDATE "users" SET "mfaMethod" = 'TOTP' WHERE "mfaEnabled" = true AND "mfaSecret" IS NOT NULL;

CREATE TABLE "mfa_codes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "purpose" "MfaCodePurpose" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_codes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mfa_codes_userId_purpose_idx" ON "mfa_codes"("userId", "purpose");

ALTER TABLE "mfa_codes" ADD CONSTRAINT "mfa_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
