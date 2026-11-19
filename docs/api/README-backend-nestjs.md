# NestJS Enterprise Starter

A NestJS 11 + Prisma 7 + PostgreSQL starter built around a **zero-trust authorization** model. A classic RBAC `users` table holds every identity; a coarse `type` (`SYSTEM` vs `MEMBER`) separates the platform **control plane** (system operators who manage tenants, feature flags and system settings) from the tenant **application plane**, while all fine-grained authority comes from roles/permissions plus a `Role.rank` hierarchy. Public listings are backed by a Postgres view so staff can never leak through them. Privileged accounts are hardened with opt-in 2FA (emailed codes by default, authenticator apps optional, enforceable per role), step-up re-auth and anti-escalation. Email verification, refresh-token rotation, admin first-sign-in, audit logging, scheduled archival, and a pluggable storage layer all ship out of the box.

> The rewrite that produced this layout is documented in `docs/implementation-plan.md`. The threat model and design rationale live in `docs/admin-users-architecture.fr.md` (French) and `docs/code-review-2026-05-29.en.md` / `.fr.md`.

## Table of contents

- [Architecture at a glance](#architecture-at-a-glance)
- [Quick start](#quick-start)
- [Endpoints](#endpoints)
- [Authorization model](#authorization-model)
- [Schema](#schema)
- [Environment variables](#environment-variables)
- [npm scripts](#npm-scripts)
- [Audit logging](#audit-logging)
- [Storage](#storage)
- [Cron jobs](#cron-jobs)
- [Testing](#testing)
- [Production checklist](#production-checklist)

## Architecture at a glance

| Concern                                                | Where                                                                                                                            |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Identity (login + verification + must-change-password) | `users` table; `type` ∈ {`SYSTEM`, `MEMBER`} splits the control plane from the application plane                                 |
| Authority                                              | role/permission graph + `Role.rank` hierarchy (`SYSTEM_ADMIN` 100 > `SUPER_ADMIN` 80 > `ADMIN` 60 > `USER` 10)                   |
| Profile (shared fields)                                | `user_profiles` table, 1:1 with `users`, cascade delete                                                                          |
| Public user listing                                    | `public_users` Postgres view — `WHERE type = 'MEMBER'` baked in                                                                  |
| Admin directory                                        | `admin_directory` Postgres view — staff (`type='SYSTEM'` or `rank >= 60`)                                                        |
| RBAC                                                   | `roles`, `permissions`, `user_roles`, `role_permissions` (all global)                                                            |
| Tenants                                                | `tenants` registry + nullable `users.tenantId` (row-level scoping scaffolded via `tenantScope`)                                  |
| Admin hardening                                        | 2FA (email / TOTP), step-up re-auth, anti-escalation, session hardening — see [docs/ADMIN_HARDENING.md](docs/ADMIN_HARDENING.md) |
| Refresh / reset / verification tokens                  | sha256 hashes stored, raw bytes never persisted                                                                                  |
| Login method                                           | `User.loginMethod` ∈ {`PASSWORD`, `OTP`, `BOTH`}; OTP rows in `login_otps` table                                                 |
| OTP delivery                                           | Email (existing) + SMS via `SmsProvider` (Twilio + null providers)                                                               |
| Audit log                                              | `audit_logs` (separate from app `logs`) with archive + retention crons                                                           |
| File storage                                           | `files` table referencing per-user-prefixed keys in a pluggable `StorageProvider`                                                |

Guard order (registered globally in `app.module.ts`):

1. `ThrottlerGuard` — rate limit before any other work
2. `JwtAuthGuard` — populates `request.user` (skips `@Public()`)
3. `MustChangePasswordGuard` — locks admin first-sign-in to the change-initial-password loop
4. `PermissionsGuard` — **deny by default**: route without `@RequirePermissions` / `@RequireAnyPermission` / `@Authenticated` / `@Public` → 403
5. `OwnershipGuard` — when `@CheckOwnership` is declared, verifies the targeted row belongs to the caller

## Quick start

### Prerequisites

- Node.js ≥ 22.13
- npm ≥ 9
- PostgreSQL 13+

### Setup

```bash
git clone <your-repo-url>
cd nestjs-starter
npm install

# 1. Configure the database + the initial admins
cp .env.example .env
# Edit .env — at minimum:
#   DATABASE_URL, JWT_SECRET, JWT_REFRESH_SECRET
# The initial super-admin and system-admin are optional: leave the
# INITIAL_SUPER_ADMIN_* / INITIAL_SYSTEM_ADMIN_* vars blank to fall back to the
# shared base defaults in src/common/constants/default-admins.ts:
#   admin.kaeyros2024@yopmail.com  /  sysadmin.kaeyros2024@yopmail.com
#   password  INITIAL_*_PASSWORD, or a random one printed once by the seed (mustChangePassword=true)
# Set the vars to override (password policy: 10+ chars, upper+lower+digit+symbol).

# 2. Apply the migration + seed
npm run db:generate
npm run db:migrate:deploy        # or db:migrate for dev with shadow DB
npm run db:seed

# 3. Start
npm run start:dev
```

The API listens on `http://localhost:3000/api/v1` (`/{API_PREFIX}/v{API_VERSION}`); Swagger at `http://localhost:3000/docs`.

### First boot dance

The seeded admins have `mustChangePassword=true` and are locked into the change-initial-password loop on login:

```bash
# 1. Login (base default super-admin, or your INITIAL_SUPER_ADMIN_* override)
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -c /tmp/cookies.txt \
  -d '{"email":"admin.kaeyros2024@yopmail.com","password":"<SEED_PASSWORD>"}'

# 2. Most routes return 403 ("you must change your initial password") until this
#    completes. `newEmail` is OPTIONAL — while the account still carries a base
#    default email, you may personalise it here in the same call:
curl -X POST http://localhost:3000/api/v1/auth/change-initial-password \
  -H 'content-type: application/json' \
  -H "Authorization: Bearer <accessToken>" \
  -d '{"currentPassword":"<SEED_PASSWORD>","newPassword":"<NEW_STRONG_PASSWORD>","newEmail":"you@company.com"}'

# 3. Login again with the new email + password to get a fresh token; the lockout is now lifted.
```

> The email change is only accepted on this first-login route and only while the
> account's email is still one of the base defaults — once personalised (or on
> any non-default account) the field is rejected with 400.

## Endpoints

### Public (`@Public()`)

| Method | Path                           | Description                                                                             |
| ------ | ------------------------------ | --------------------------------------------------------------------------------------- |
| POST   | `/auth/register`               | Self-registration. Sends verification email. No tokens until verified.                  |
| POST   | `/auth/login`                  | Email + password → access token (body) + refresh cookie. Refused for OTP-only accounts. |
| POST   | `/auth/login/request-otp`      | Silent (always 200) — sends a 6-digit OTP via email or SMS (per `channel`).             |
| POST   | `/auth/login/verify-otp`       | Submit `{ email, code }` → same response as `/auth/login`.                              |
| POST   | `/auth/refresh`                | Rotate the refresh cookie + return a new access token.                                  |
| POST   | `/auth/verify-email/code`      | Submit `{ email, code }` from the verification email.                                   |
| POST   | `/auth/verify-email/link`      | Submit `{ token }` from the verification email link.                                    |
| GET    | `/auth/verify-email?token=…`   | GET shortcut for the verification link.                                                 |
| POST   | `/auth/resend-verification`    | Silent (always 200) — resend the verification email.                                    |
| POST   | `/auth/request-password-reset` | Silent (always 200) — emails a reset link.                                              |
| POST   | `/auth/reset-password`         | Consume the reset token and choose a new password.                                      |
| GET    | `/health`                      | Liveness via `@nestjs/terminus`.                                                        |

### Authenticated (`@Authenticated()` or `@RequirePermissions(...)`)

| Method | Path                            | Permission                             | Description                                                                 |
| ------ | ------------------------------- | -------------------------------------- | --------------------------------------------------------------------------- |
| POST   | `/auth/logout`                  | `@Authenticated`                       | Revoke the refresh token; clear cookie. Allowed during password change.     |
| GET    | `/auth/me`                      | `@Authenticated`                       | Current user with roles + permissions.                                      |
| POST   | `/auth/change-password`         | `@Authenticated`                       | Change own password.                                                        |
| POST   | `/auth/change-initial-password` | `@Authenticated`                       | Complete the admin first-sign-in. Allowed during password change.           |
| GET    | `/users/me`                     | `@Authenticated`                       | Own profile (works for users and admins).                                   |
| PATCH  | `/users/me`                     | `profile:update:own`                   | Update own profile fields.                                                  |
| GET    | `/users`                        | `accounts:read`                        | Paginated list of end-users — admins NEVER appear (the view excludes them). |
| GET    | `/users/:id`                    | `accounts:read`                        | Get a single end-user.                                                      |
| POST   | `/files`                        | `files:upload`                         | Upload a file (10 MB cap, MIME allowlist).                                  |
| GET    | `/files/me`                     | `files:read:own`                       | List your own files.                                                        |
| GET    | `/files/:id/download`           | `files:read:own` + `@CheckOwnership`   | Presigned GET URL (1 h).                                                    |
| DELETE | `/files/:id`                    | `files:delete:own` + `@CheckOwnership` | Soft-delete.                                                                |

### Admin (`/admin/*`)

| Method | Path | Permission | Description |
| --------------------------- | ----------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------- | ------- | --------------------------------- | --------------------------- |
| GET / POST / PATCH | `/admin/accounts[/:id]` | `accounts:read` / `accounts:create` / `accounts:update` | List, create (sends admin-invite email when kind ≠ USER), update. |
| POST | `/admin/accounts/:id/disable` & `/enable` | `accounts:disable` | Disable revokes all refresh tokens. |
| DELETE | `/admin/accounts/:id` | `accounts:delete` | Hard delete (cannot delete yourself). |
| PUT | `/admin/accounts/:id/roles` | `roles:assign` | Replace the account roles. |
| GET / POST / PATCH / DELETE | `/admin/roles[/:id]` | `roles:read                                             | create                                                            | update  | delete` | System roles are read-only. |
| PUT | `/admin/roles/:id/permissions` | `permissions:assign` | Replace role permissions. |
| GET / POST / DELETE | `/admin/permissions[/:id]` | `permissions:read                                       | create                                                            | delete` | System permissions are read-only. |
| GET | `/admin/audit` | `audit:read` | Filterable audit log listing. |

## Authorization model

Permission names follow `resource:action[:scope]`. `:own` indicates own-resource scope and pairs with `@CheckOwnership` to load the targeted record and compare its `ownerAccountId` against `request.user.id`.

### Seeded RBAC

- **SYSTEM_ADMIN** (rank 100, `type=SYSTEM`) — the control plane. Owns `system:settings:*`, `tenants:*` and `features:*` (feature/module flags are system-level). Provisioned only by the seed (break-glass, never grantable via the API). See [docs/ADMIN_HARDENING.md](docs/ADMIN_HARDENING.md).
- **SUPER_ADMIN** (rank 80, `type=MEMBER`) — every application-plane permission (all of the above minus the control plane). Can create another super admin and grant the `SUPER_ADMIN` role.
- **ADMIN** (rank 60) — operates users; reads audit and logs. Cannot edit the RBAC structure or the control plane.
- **USER** (rank 10) — `profile:read:own`, `profile:update:own`, `files:upload`, `files:read:own`, `files:delete:own`.

Authority is rank-based: managing a user or granting a role requires a strictly higher rank than the target, so nobody can escalate themselves or a peer to their own level.

### Authoring a new endpoint

```ts
import { RequirePermissions } from '@common/decorators/require-permissions.decorator';
import { CheckOwnership } from '@common/decorators/check-ownership.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';

@RequirePermissions('posts:update:own')
@CheckOwnership({ resource: 'post', param: 'id' })
@Patch(':id')
update(@Param('id') id: string, @Body() dto: UpdatePostDto, @CurrentUser('id') accountId: string) {
  return this.postsService.update(id, dto, accountId);
}
```

…and register the resolver in the feature module:

```ts
@Injectable()
export class PostsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: OwnershipResolverRegistry,
  ) {}
  onModuleInit() {
    this.registry.register('post', async (id) => {
      const post = await this.prisma.post.findUnique({ where: { id }, select: { authorId: true } });
      return post ? { ownerAccountId: post.authorId } : null;
    });
  }
}
```

If you forget the decorator, the route is denied (`PermissionsGuard` is deny-by-default). If you forget the resolver, the request returns 500 — never a silent allow.

## OTP login

Each account carries a `loginMethod` (`PASSWORD` | `OTP` | `BOTH`, default `PASSWORD`). Super admin sets it via `PATCH /admin/accounts/:id { loginMethod: 'OTP' }`.

```
PASSWORD     /auth/login works.   /auth/login/request-otp refused silently.
OTP          /auth/login refused. /auth/login/request-otp works.
BOTH         Both flows work. The frontend picks per attempt.
```

OTP flow (email or SMS):

```
POST /auth/login/request-otp { email, channel?: 'EMAIL' | 'SMS' }   → 200 silent
POST /auth/login/verify-otp  { email, code }                        → 200 + tokens
```

- 6-digit code via `crypto.randomInt`, configurable length and TTL (`LOGIN_OTP_TTL_MINUTES`, default 5 min).
- Attempt cap of 5 per code; exceeding the cap voids the OTP.
- SMS dispatch requires `Profile.phone` on the account; missing phone = silent miss (no enumeration).
- `request-otp` is silent (always 200) regardless of whether the email exists or the account is OTP-eligible. The frontend just says "if your account is eligible, a code has been sent."

### Admin invite for OTP-only admins

When super admin creates an admin with `loginMethod: 'OTP'`:

- No temp password is generated; `account.password` gets a random unguessable hash never sent to anyone.
- `mustChangePassword` stays `false` (nothing to rotate).
- The `admin-invite-otp.hbs` email is sent instead of `admin-invite.hbs`: "Your admin account is ready — request a sign-in code at /auth/login/request-otp."
- The admin signs in via the regular OTP flow on day one.

For `BOTH`, the temp-password + `mustChangePassword=true` flow is kept (they need a password they can rotate). For `PASSWORD`, the current flow is unchanged.

## Schema

```
users               id, email, password, type (SYSTEM|MEMBER), tenantId?,
                    loginMethod (PASSWORD|OTP|BOTH),
                    isActive, isEmailVerified, mustChangePassword,
                    mfaSecret? (encrypted), mfaEnabled, mfaMethod, mfaEnrolledAt,
                    lastLoginAt, failedLoginAttempts, lockedUntil, ...
user_profiles       1:1 with users (firstName, lastName, phone, avatar, bio)
tenants             id, name, slug, isActive, deletedAt, createdBy
roles, permissions, user_roles, role_permissions   (roles carry `rank`)
refresh_tokens      tokenHash (sha256), expiresAt, revokedAt, replacedById
password_resets     tokenHash, expiresAt, usedAt
email_verifications code, tokenHash, expiresAt, attempts, usedAt
login_otps          code, channel (EMAIL|SMS), expiresAt, attempts, usedAt
audit_logs          actorUserId, tenantId?, action, resource, status, metadata, ipAddress, ...
logs                application logs (winston DB transport)
files               userId, storageKey, mimeType, size, ...

public_users        VIEW — users JOIN user_profiles WHERE type = 'MEMBER' AND isActive
admin_directory     VIEW — users JOIN user_profiles WHERE type = 'SYSTEM' OR rank >= 60
```

## Environment variables

The environment is validated **at startup** by `src/config/env.validation.ts`
(wired into `ConfigModule` via `validate`). If a required variable is missing or
malformed the process refuses to boot and prints a single aggregated error
listing every problem at once — no more discovering a bad config deep inside a
request handler. Validation is env-aware: secrets and provider credentials are
enforced only when `APP_ENV`/`NODE_ENV` is `staging` or `production`, so
development and test stay frictionless. See `.env.example` for the full set.

### Required everywhere

| Key                 | Notes                                                                      |
| ------------------- | -------------------------------------------------------------------------- |
| `DATABASE_URL`      | PostgreSQL connection string                                               |
| `DATABASE_URL_TEST` | Used by Jest                                                               |
| `API_VERSION`       | Major API version — every route is served under `/{API_PREFIX}/v{version}` |

Every route lives under `/{API_PREFIX}/v{API_VERSION}` (default `/api/v1`) via
NestJS URI versioning. `API_VERSION` has no fallback on purpose: the version is
part of the public contract, so the app refuses to boot without it. It accepts
`1` or `v1` — the `v` is added when building the URI either way. A controller can
still pin or exempt itself with `@Version('2')` / `VERSION_NEUTRAL`.

### Required in staging / production

| Key                  | Notes                                                                              |
| -------------------- | ---------------------------------------------------------------------------------- |
| `JWT_SECRET`         | Min 32 chars                                                                       |
| `JWT_REFRESH_SECRET` | Min 32 chars                                                                       |
| Provider creds       | Per selected provider: `S3_*` (s3), `TWILIO_*` (twilio), SMTP/SES/SendGrid (email) |

### Initial admins (first boot only)

All optional — leave blank to use the base defaults in `src/common/constants/default-admins.ts`
(`admin.kaeyros2024@yopmail.com` / `sysadmin.kaeyros2024@yopmail.com`, password from `INITIAL_*_PASSWORD` or printed once by the seed).

| Key                             | Notes                                                     |
| ------------------------------- | --------------------------------------------------------- |
| `INITIAL_SUPER_ADMIN_EMAIL`     | Super-admin email; defaults to the base value if blank    |
| `INITIAL_SUPER_ADMIN_PASSWORD`  | Min 10 chars, upper + lower + digit + symbol              |
| `INITIAL_SYSTEM_ADMIN_EMAIL`    | System-admin (control plane) email; base default if blank |
| `INITIAL_SYSTEM_ADMIN_PASSWORD` | Same password policy                                      |

### Auth tuning

| Key                               | Default               |
| --------------------------------- | --------------------- |
| `JWT_EXPIRES_IN`                  | `15m`                 |
| `JWT_REFRESH_EXPIRES_IN`          | `7d`                  |
| `BCRYPT_ROUNDS`                   | `12`                  |
| `EMAIL_VERIFICATION_TTL_MINUTES`  | `15`                  |
| `PASSWORD_RESET_TTL_MINUTES`      | `60`                  |
| `LOGIN_LOCKOUT_THRESHOLD`         | `5`                   |
| `LOGIN_LOCKOUT_DURATION_MINUTES`  | `15`                  |
| `VERIFICATION_CODE_LENGTH`        | `6`                   |
| `LOGIN_OTP_TTL_MINUTES`           | `5`                   |
| `THROTTLE_TTL` / `THROTTLE_LIMIT` | `60` / `100` (global) |

### SMS (used by OTP login when an account opts in via SMS)

| Key                                                               | Default  |
| ----------------------------------------------------------------- | -------- |
| `SMS_PROVIDER`                                                    | `twilio` |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | —        |

If Twilio creds aren't set, the `null` provider takes over and logs outbound messages instead of sending them. Local dev keeps working with no Twilio account.

### Storage

| Key                                                                     | Default                                                     |
| ----------------------------------------------------------------------- | ----------------------------------------------------------- |
| `STORAGE_PROVIDER`                                                      | `s3`                                                        |
| `S3_BUCKET` / `S3_REGION` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | —                                                           |
| `STORAGE_MAX_UPLOAD_BYTES`                                              | `10485760` (10 MB)                                          |
| `STORAGE_ALLOWED_MIME`                                                  | `image/png,image/jpeg,image/webp,image/gif,application/pdf` |

### Audit

| Key             | Default                               |
| --------------- | ------------------------------------- |
| `AUDIT_ENABLED` | unset → **`true` in production only** |

`'true'` / `'false'` force the trail on or off in any environment; any other value aborts the boot (`validateEnv`) rather than silently reading as `false`. Gates **writes** only — `GET /admin/audit` always serves whatever rows exist.

### Retention (cron windows)

| Key                        | Default |
| -------------------------- | ------- |
| `LOG_ARCHIVE_AFTER_DAYS`   | `30`    |
| `AUDIT_ARCHIVE_AFTER_DAYS` | `30`    |
| `AUDIT_RETENTION_DAYS`     | `90`    |

## npm scripts

```bash
npm run start:dev            # watch-mode API
npm run build                # production build (also runs as the pre-commit smoke test)
npm run lint / typecheck     # ESLint + tsc --noEmit
npm run test                 # Jest unit suite (uses DATABASE_URL_TEST)
npm run test:e2e             # supertest e2e
npm run test:all             # setup test DB + unit + e2e

npm run db:generate          # prisma generate
npm run db:migrate           # prisma migrate dev (with shadow DB)
npm run db:migrate:deploy    # prisma migrate deploy (production)
npm run db:seed              # idempotent — provisions permissions, roles, and the initial super admin

npm run docker:dev / prod    # local + production stacks
```

## Audit logging

Every state-changing controller method on `/admin/*` and the auth lifecycle events (LOGIN, LOGIN_FAILED, LOGOUT, ACCOUNT_CREATED, EMAIL_VERIFIED, PASSWORD_CHANGED, PASSWORD_RESET_REQUESTED, PASSWORD_RESET_COMPLETED) write a row to `audit_logs`. Two integration paths:

- **Declarative** (controllers): `@Audit({ action: AuditAction.ROLE_CREATED, resource: 'role' })`. `AuditInterceptor` writes on success **and** failure.
- **Imperative** (services): `AuditService.log({ action, actorAccountId, ... }, request?)`. Used by `AuthService` for events that fire mid-request before `request.user` exists (e.g. `LOGIN_FAILED`).

`AuditService` is `@Global`, so any provider can inject it. Failures to persist the audit row are logged but never thrown — the underlying request must succeed.

**Environment switch.** Writes are gated by `AUDIT_ENABLED` (see [Audit](#audit) above): **on in production, off everywhere else** unless you set it explicitly. When off, `AuditService.log()` is a no-op and `AuditInterceptor` leaves the response stream untouched — no call site changes, no conditionals to sprinkle through services. The resolved state is logged once at startup (`Audit trail ENABLED/DISABLED`).

**Tenant scoping.** Each row carries a `tenantId` — the actor's tenant, derived automatically from the actor when not supplied explicitly (SYSTEM operators produce platform-level rows with `tenantId = null`). Reads are isolated accordingly: a tenant member sees **only their own tenant's** trail (the `tenantId` query param is ignored for them), while a SYSTEM operator sees everything and may filter with `?tenantId=`.

**Resolved names.** Alongside the `*Id` fields (the source of truth), each row stores human-readable **snapshots** resolved at write time: `actorName` (actor's profile name), `tenantName`, and `resourceName` (the target's label — user email for `account`, role/permission/tenant name). They are captured at the moment of the action, so the trail stays legible even after the referenced row is renamed or deleted. Resolution is best-effort and never blocks the audit write; callers may also pass any of these explicitly to override. `resourceName` resolves only when the route carries the resource id (update/delete/disable/enable — not create, whose id isn't in the URL).

`GET /admin/audit?action=...&actorUserId=...&tenantId=...&status=...&from=...&to=...` for filtered reads (gated by `audit:read`).

## Storage

```ts
@Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider;

await storage.put({ key, body, mimeType, metadata });
await storage.remove(key);
const url = await storage.getDownloadUrl(key, { expiresIn: 3600 });
```

S3 ships as the first concrete provider. Local-disk / Cloudinary / Azure drop into `src/modules/storage/providers/` and slot into the factory in `storage.module.ts`. Application code does **not** import any SDK.

`FilesService` enforces:

- Per-account key prefix `accounts/<accountId>/<uuid>-<safe-filename>`
- MIME allowlist (`STORAGE_ALLOWED_MIME`)
- Size cap (`STORAGE_MAX_UPLOAD_BYTES`)
- Presigned **GET** for downloads (never a PUT URL)

## Feature flags & module activation

Turn whole modules or individual sub-features on/off at runtime — globally or for
specific test users — with no redeploy. DB-backed registry + a pure evaluation
engine; the canonical closed-beta case is "OFF for everyone, forced ON for a few
testers".

```ts
// gate a route (pair with @Authenticated/@RequirePermissions — feature ≠ RBAC)
@RequireFeature(FeatureKey.BETA_NEW_DASHBOARD)
@Get('dashboard/v2') getNewDashboard() {}
```

- Keys are dot-namespaced: `beta` is a module, `beta.new-dashboard` a sub-feature.
  Turning a module OFF turns its sub-features OFF; a per-account override wins over
  the global default at each level.
- Frontend reads `GET /api/v1/features` once after login → `{ key: boolean }` map to
  show/hide UI. Server-side `FeatureGuard` enforces it (403), so the map is UX only.
- Admin API under `/api/v1/features/definitions` (gated by `features:read` /
  `features:manage`); set a tester override with
  `PUT /api/v1/features/definitions/:key/overrides { userId, enabled }`.

Full model, API reference and a drop-in React `FeatureProvider`/`useFeature` hook:
[`docs/FEATURE_FLAGS.md`](docs/FEATURE_FLAGS.md).

## Cron jobs

`JobsModule` (uses `@nestjs/schedule`):

- **LogArchiveJob** — daily 02:00. Gzipped JSONL of logs older than `LOG_ARCHIVE_AFTER_DAYS` uploaded to `archives/logs/<date>.jsonl.gz`, then deleted from the DB.
- **AuditArchiveJob** — daily 02:30 archives `audit_logs` to `archives/audit-logs/...` and stamps `archivedAt`. Daily 03:00 purges archived rows older than `AUDIT_RETENTION_DAYS`.
- **TokenCleanupJob** — hourly. Sweeps expired refresh tokens (30-day grace), email verifications and password resets (7-day grace).

## Testing

```bash
npm run test           # Jest unit
npm run test:e2e       # supertest e2e (uses test/jest-e2e.json)
npm run test:setup     # bootstrap the test DB via scripts/setup-test-db.sh
npm run test:all       # setup + unit + e2e
```

The new authz layer ships with focused unit specs:

- `src/common/guards/__tests__/permissions.guard.spec.ts` — deny-by-default semantics, `@RequirePermissions`, `@RequireAnyPermission`, `@Public`, `@Authenticated`.
- `src/common/guards/__tests__/ownership.guard.spec.ts` — registry lookup, 401 / 404 / 403 / 500 paths.

## Production checklist

1. `INITIAL_SUPER_ADMIN_*` set on first boot, then **never again** after the row exists.
2. `JWT_SECRET` and `JWT_REFRESH_SECRET` set to strong random values.
3. `CORS_ORIGIN` pinned (no wildcard).
4. `SWAGGER_ENABLED=false` in production or restrict by domain.
5. Storage credentials live in the deployment secret manager; `.env` never committed.
6. `LOG_DB_ENABLED=true` only if you want Winston writes in the DB; the cron archival assumes you do.
7. Run `npm run db:migrate:deploy` then `npm run db:seed` as part of the deploy pipeline.
8. Confirm cron output lands in `archives/...` of the configured bucket within the first 24 h.

## License

MIT.
