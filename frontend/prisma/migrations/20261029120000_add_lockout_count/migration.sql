-- Consecutive lockouts since the last successful login, for escalating lock durations.
ALTER TABLE "users" ADD COLUMN "lockoutCount" INTEGER NOT NULL DEFAULT 0;
