> Migrated with the API to the Next.js app: `baseUrl` now points at
> http://localhost:3010/api (`npm run dev`). The former `npm run postman:e2e`
> wrapper (which reset the admin accounts in the database) is archived in
> `docs/api/legacy-scripts/`; run the collection directly with newman:
> `npx newman run postman/nestjs-starter.postman_collection.json -e postman/local.postman_environment.json`.

# Postman E2E suite

Automated smoke test of every API endpoint.

## Files

| File                                     | Purpose                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `nestjs-starter.postman_collection.json` | The collection (import into Postman, or run with newman)                   |
| `local.postman_environment.json`         | Environment: `baseUrl`, admin + system-admin credentials, manual-flow vars |
| `sample.png`                             | 1×1 PNG fixture used by the file-upload request                            |

## Run it

**One command (recommended).** With the server already running
(`npm run start:dev`), just:

```bash
npm run postman:e2e
```

`scripts/run-postman.sh` resets the two admins to clean seed state (fresh
password, no MFA — so the run is fully repeatable), re-seeds a super-admin +
system-admin, and runs newman with the right credentials. Override the
system-admin with `SYS_ADMIN_EMAIL` / `SYS_ADMIN_PASSWORD` env vars if you like.
Still **wait ~60 s between runs** (auth throttle — see Caveats).

### Manual steps (equivalent)

```bash
# 1. start the stack
npm run docker:dev          # or your own Postgres
npm run db:migrate:deploy
#    Seed a super-admin and a system-admin. With the INITIAL_* vars blank both
#    fall back to the base defaults (admin.kaeyros2024@yopmail.com /
#    sysadmin.kaeyros2024@yopmail.com, password from INITIAL_SYSTEM_ADMIN_PASSWORD or printed once by the seed):
npm run db:seed
npm run start:dev

# 2. edit postman/local.postman_environment.json (or pass --env-var to newman):
#    adminEmail       = INITIAL_SUPER_ADMIN_EMAIL
#    adminPassword    = INITIAL_SUPER_ADMIN_PASSWORD
#    sysAdminEmail    = INITIAL_SYSTEM_ADMIN_EMAIL      (leave EMPTY to skip the control-plane folders)
#    sysAdminPassword = INITIAL_SYSTEM_ADMIN_PASSWORD

# 3. run the suite (CLI)
npm run test:postman
```

Or in the Postman app: _Import_ both JSON files, select the environment, and use
**Run collection**. Re-select `sample.png` on the upload request the first time
(Postman resolves file paths per machine).

## What the scripts automate

- **2FA login** — privileged accounts (super-admin, system-admin; rank ≥ ADMIN)
  are challenged at login. The collection completes it end-to-end: it enrols
  during login (persisting the returned TOTP secret into `adminMfaSecret` /
  `sysAdminMfaSecret`), **generates the 6-digit code itself** (RFC 6238 TOTP via
  the bundled `crypto-js` — no authenticator app needed), and posts it to
  `/auth/login/mfa`. Non-privileged logins get a token directly.
- **Forced first-login password change** — if a seeded admin still has
  `mustChangePassword=true`, the collection calls `change-initial-password`,
  persists the new password (`adminPassword` / `sysAdminPassword`), and re-logs in
  (completing the 2FA challenge again). Subsequent runs skip these steps.
- **Step-up re-auth** — the control-plane folders call `POST /auth/step-up`
  (password + generated TOTP) before every `@StepUp`-protected mutation; the
  short-lived `stepup` cookie rides along via the cookie jar. One folder also
  asserts a mutation is **denied 403 `STEP_UP_REQUIRED`** once the cookie is cleared.
- **Control plane (system-admin)** — bootstraps a `SYSTEM_ADMIN` session, then
  exercises Tenants (create → read → update → delete) and Feature Flags (create →
  list → per-user override → delete). The whole section **self-skips when
  `sysAdminEmail` is empty**, so the collection still runs without a system-admin.
- **Resource chaining** — creates permission → role (with that permission) →
  account (with that role) using **unique names per run**, exercises every
  read/update endpoint, then deletes everything in the Cleanup folder. Safe to re-run.
- **Refresh cookie** — `POST /auth/refresh` relies on the `refreshToken` cookie
  set at login; Postman/newman keep the cookie jar within a run.

## Caveats

- **Throttling**: the whole `/auth` surface is rate-limited to **10 req/min**
  (hardcoded in `auth.controller.ts`). A single full run of this collection makes
  well over a dozen auth calls (two admin bootstraps + step-ups), so **wait ~60s
  between full runs** or you'll see 429s cascade through the control-plane folders.
  A single clean run against freshly-seeded admins passes end-to-end.
- **2FA is stateful**: on the first run each privileged admin enrols and the TOTP
  secret is saved to the environment. To reset (e.g. re-test enrolment), delete the
  admin rows and re-seed, and clear `adminMfaSecret` / `sysAdminMfaSecret`.
- **Health check**: returns `503` on memory-constrained machines (the `memory_rss`
  indicator threshold) — the test accepts both `200` and `503` since that is
  environmental, not an API fault.
- **Files folder**: needs real S3 credentials (`S3_BUCKET`, `S3_REGION`,
  `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) — `s3` is the only storage
  provider shipped. Without them the upload test passes leniently (expects a
  4xx/5xx) and download/delete are skipped.
- **`99 Manual` folder**: endpoints that need an emailed token/code
  (verify-email, reset-password, OTP login). Skipped unless the environment
  variable `runManual=true`. With `EMAIL_PREVIEW_MODE=true` every email's
  Ethereal preview URL is printed in the server logs — grab the token/code
  there and fill `manualEmail` / `manualToken` / `manualCode`.
