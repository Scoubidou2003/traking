# Code Review — nestjs-starter

- **Date:** 2026-07-24
- **Reviewer:** Claude (nestjs-backend-review skill)
- **Scope:** full repository, branch `develop`
- **Method:** codebase mapping, pattern-based candidate search, then reading and reasoning about
  each candidate (`file:line` evidence); end-to-end tracing of the authentication, refresh-token,
  password-reset, and owned-resource modification flows.

---

## Overview

The foundation is **solid and mature**: clean module decomposition, RBAC re-resolved on every
request (immediate revocation), a deny-by-default permissions guard, atomic refresh-token rotation
with reuse/theft detection, a global exception filter with a consistent response body, centralized
i18n, a logging pipeline with S3 archival + retention crons, and a test suite that exercises **real
logic** (not mocks-of-mocks) with e2e coverage of the critical flows.

The issues found are not architectural flaws but **consistency leaks**: duplicated abstractions (two
S3 clients, two Prisma error translators, one dead utility file), **incomplete log
redaction/sanitization** that lets plaintext passwords and OTPs through, **email/SMS bodies frozen
in English** while only the subject is translated, and a few multi-responsibility services. No S1
(critical exploitable) findings; the bulk is S2/S3 and fixable layer by layer.

Recurring themes: (1) **DRY** — several divergent sources of truth; (2) **sanitization and i18n
consistency** — the right machinery exists but isn't applied everywhere; (3) **separation of
concerns** in `UsersService` and `EmailService`.

---

## Checkpoint summary table

| #   | Checkpoint                                        |        Status        | Max severity |
| --- | ------------------------------------------------- | :------------------: | :----------: |
| 1   | Code structure & modules                          | ⚠️ Pass with remarks |      🟡      |
| 2   | Module decomposition                              |       ❌ Fail        |      🟠      |
| 3   | Logging (bucket, endpoint, 30-day cron)           |       ❌ Fail        |      🟠      |
| 4   | Guards & access control                           | ⚠️ Pass with remarks |      🟢      |
| 5   | Error handling, HTTP status codes & error logging |       ❌ Fail        |      🟠      |
| 6   | Internationalization (i18n)                       |       ❌ Fail        |      🟠      |
| 7   | Performance & N+1                                 | ⚠️ Pass with remarks |      🟡      |
| 8   | Complexity, SoC & decoupling                      | ⚠️ Pass with remarks |      🟡      |
| 9   | DRY & KISS                                        |       ❌ Fail        |      🟠      |
| 10  | Recommended patterns                              | ⚠️ Pass with remarks |      🟡      |
| 11  | Unit & integration tests                          | ⚠️ Pass with remarks |      🟡      |

**Tally: 0 ✅ / 6 ⚠️ / 5 ❌**

> The 5 "Fail" verdicts are each carried by a single S2 finding; none are structural. The
> foundations (RBAC, guards, token rotation, global filter, retention crons) are sound.

---

## Findings — severity S2 (High)

### 1. [CP5] Passwords and OTP codes written to logs in cleartext

**Location:** `src/common/filters/http-exception.filter.ts:149-165`

```ts
const sensitiveFields = ['password', 'token', 'secret', 'apiKey', 'creditCard'];
for (const field of sensitiveFields) {
  if (field in sanitized) {
    sanitized[field] = '[REDACTED]';
  }
}
```

**Why it's a problem:** redaction is **exact-key** only. It misses `newPassword`, `currentPassword`
(change-password / reset-password / change-initial-password flows) and `code` (OTP / email
verification). Since `logWithMeta` runs for **every** exception — including a `ValidationPipe` 400 on
a weak password — a failed `reset-password` or `change-password` request logs the plaintext
password; a failed `verify-otp` logs the OTP. These land in Winston, the database, and the remote
S3 bucket.

**Recommendation:** match sensitive keys **case-insensitively and by substring** (`password`,
`token`, `secret`) and add `code`, `otp`, `newPassword`, `currentPassword`, `refreshToken`.
Ideally centralize this redaction in a Winston `format` applied in `winston.config.ts` so it also
covers logs emitted outside the filter.

### 2. [CP3] No log redaction/sanitization layer; the full URL (with query string) is logged

**Location:** `src/common/interceptors/logging.interceptor.ts:21-27` → `src/common/logging/logger.service.ts:77-92`

**Why it's a problem:** no scrubbing exists anywhere in the application log pipeline.
`logHttpRequest` logs `url` verbatim, and `db-transport.ts:39-47` / `winston.config.ts` JSON-
serialize the meta with no filter. Any token/OTP/reset value carried in a query string (`?token=`,
`?code=`) is persisted to file, to the database, and shipped to S3 unredacted.

**Recommendation:** add a redaction step (key allowlist or a regex stripping
`password|token|otp|secret|authorization` from URLs and meta) in `LoggerService` or via a Winston
`format`; strip the query string from the logged URL in `logHttpRequest`. This fix and finding #1
share the same solution: a single centralized redaction function.

### 3. [CP2 / CP9] Two parallel S3 abstractions and two log-archival paths

**Location:** `src/modules/aws/aws.service.ts` (203 lines) vs `src/modules/storage/providers/s3-storage.provider.ts`

**Why it's a problem:** both wrap the S3 SDK. The clean DI-token abstraction (`STORAGE_PROVIDER` /
`StorageProvider`) is used by `files.service.ts:36` and `jobs/log-archive.job.ts:17,55`. `AwsService`
is used **only** by `winston.config.ts:8,61-65`. Net effect: logs are shipped to S3 by **two paths**
(the Winston transport via `AwsService`, plus `log-archive.job` via `StorageProvider`), through two
independent S3 clients/configs — double maintenance, redundant uploads, and `AwsService` bypasses
the storage seam the rest of the app standardized on.

**Recommendation:** converge onto `StorageProvider`. Route the Winston S3 upload through the storage
module (or drop that upload entirely since `log-archive.job` already covers archival), then delete
`modules/aws`.

### 4. [CP1 / CP9] Dead utility file duplicating the filter's Prisma error translation

**Location:** `src/common/utils/prisma-error-handler.util.ts` (entire file, lines 12-38)

**Why it's a problem:** `rg -n "prisma-error-handler" src` returns only its own test — the file is
**imported nowhere**. It re-implements the P2002/P2025/P2003/P2014 mapping already present — with
**different** messages and HTTP codes — in `http-exception.filter.ts:170-256`. Two divergent sources
of truth, one of them dead. The util's `default:` branch also returns
`` `Database error: ${error.message}` `` to the client (internal detail leak), which would be a CP5
problem if the file were wired in.

**Recommendation:** delete the util (and its spec). The global `AllExceptionsFilter` is the single,
correct place to translate Prisma errors; services should let Prisma errors propagate.

### 5. [CP6] Email/SMS bodies frozen in English; only subjects are translated

**Location:** `src/modules/email/templates/*.hbs` (e.g. `login-otp.hbs:2,7,76-88`); `src/modules/sms/sms.types.ts`

```html
<html lang="en">
  <title>Your sign-in code</title>
  <h1>Your sign-in code{{#if userName}}, {{userName}}{{/if}}</h1>
  <p>Enter this code on the sign-in page to access your account.</p>
</html>
```

**Why it's a problem:** `email.service.ts` translates only the `subject`
(`t('email.loginOtp.subject', …)`, lines 243, 265, 287, 306, 326); the `.hbs` body is a single
hardcoded-English file (no `fr` variant). A French recipient thus gets a French subject and an
English body. SMS bodies are built by callers with no i18n at all (`sms.types.ts` only carries a
`body: string`). The checkpoint requires notification/mail/SMS templates to be localized.

**Recommendation:** render bodies through i18n — either per-locale templates (`login-otp.en.hbs` /
`login-otp.fr.hbs` resolved by the caller's locale) or move body strings into the `email.*` i18n
namespaces and interpolate. Pass a resolved `lang` into `sendEmail`/`compileTemplate` instead of
relying on `I18nContext.current()`, which is usually empty for mail sent from background flows.

---

## Findings — severity S3 (Medium)

### 6. [CP5] Internal error messages returned to the client for non-HTTP errors

**Location:** `src/common/filters/http-exception.filter.ts:75-78`

```ts
} else if (exception instanceof Error) {
  status = HttpStatus.INTERNAL_SERVER_ERROR;
  message = exception.message;   // raw internal message returned to client
```

**Why it's a problem:** any `throw new Error(...)`, `TypeError`, or driver/library error has its raw
message serialized into the 500 body (`errorResponse.message`, line 90), exposing internal paths,
query fragments, or config detail.

**Recommendation:** for the generic `Error` branch, send a fixed opaque message
(`t('common.errors.internal', 'Internal server error')`) to the client while keeping
`exception.message`/stack only in the server logs (already done at line 102).

### 7. [CP6] Hardcoded English strings in service exceptions (no `t()`)

**Location:** `src/modules/users/users.service.ts:63,127,133,137,269,271,274,283,306,311`;
`src/modules/roles/roles.service.ts:28,37,60,63,78,85,103`;
`src/modules/permissions/permissions.service.ts:23,28,42`; `src/modules/logs/logs.service.ts:40`

**Why it's a problem:** `auth-session.service.ts` correctly wraps every user-facing message in
`t('auth.login.…', …)`, but these services throw raw English. The resolver and fallback machinery
(`translate.util.ts`, `i18n-lang.decorator.ts`, `I18nModule.forRoot`) is solid and centralized — it
simply isn't applied consistently.

**Recommendation:** route all user-facing exception messages through `t('…', 'fallback')` and add
the keys to `src/i18n/{en,fr}/common.json`.

### 8. [CP3] The correlation ID is generated but never attached to logs

**Location:** `src/common/middleware/request-context.middleware.ts:21-26` → `logging.interceptor.ts`

**Why it's a problem:** the middleware sets `req.requestId` and the `X-Request-Id` header, but the
interceptor never reads `requestId` and `logHttpRequest` logs only `method/url/status/userId`. Logs
therefore cannot be correlated to a request/trace.

**Recommendation:** pass `request.requestId` into the `logHttpRequest` meta and ideally propagate it
via `AsyncLocalStorage` so downstream service logs carry it too.

### 9. [CP7] Unbounded `findMany` (no `take`/pagination) on list endpoints

**Location:** `src/modules/roles/roles.service.ts:15-21`; `src/modules/permissions/permissions.service.ts:14-18`

**Why it's a problem:** `roles.list()` returns all roles with their nested permissions,
`permissions.list()` returns all permissions — no pagination. Unbounded reads grow with the table;
the role list also fans out a nested join per role.

**Recommendation:** add `clampPagination` + `take`/`skip` + `count`, as already done in
`users.service.ts:94-119` and `audit.service.ts:65-90`.

### 10. [CP7] The deep RBAC graph is re-queried on every authenticated request, uncached

**Location:** `jwt.strategy.ts:29-31` → `auth-session.service.ts:104-110` → `auth-support.service.ts:58-92`

**Why it's a problem:** every request runs an `account.findFirst` with a 3-level nested `include`
(`accountRoles → role → permissions → permission`) on the hot path for all authenticated traffic. It
is **intentional** ("re-resolved so revocation is immediate") and is a single query (not classic
N+1), but with no short-TTL cache it is the main per-request cost.

**Recommendation:** add a short-TTL cache (30–60s) keyed by account id, or embed roles/permissions in
the access token and re-validate on refresh (trading immediacy for load).

### 11. [CP8 / CP2] `UsersService` is a multi-responsibility service

**Location:** `src/modules/users/users.service.ts` (379 lines)

**Why it's a problem:** one class bundles self-service profile, admin CRUD/lifecycle, role-assignment
authorization, the admin-invite **email orchestration** inside `create()` (181-212), and a standalone
**password generator** (346-379). Moreover, the same SUPER_ADMIN guard is copy-pasted 4 times (lines
132, 223, 270, 284, + a 5th variant 308-312):

```ts
if (account.kind === AccountKind.SUPER_ADMIN && actor.kind !== AccountKind.SUPER_ADMIN) {
  throw new ForbiddenException('Only super admins can ... another super admin');
```

**Recommendation:** split self-service (`ProfileService`) from `AdminUsersService`; extract the
password generator into `common/utils/`; extract one private `assertCanManage(target, actor)` helper
replacing the 4 duplicated checks.

### 12. [CP8] `EmailService` mixes transport, templating, and the email catalog

**Location:** `src/modules/email/email.service.ts` (353 lines)

**Why it's a problem:** three responsibilities in one class — transport provisioning (smtp/ses/
sendgrid switch, 45-107), the Handlebars engine (compile/cache/helpers, 38-40 / 196-229), and the
domain email catalog. Also, several `catch (error)` use `error.message`/`error.stack` on an
implicitly-`any` error (e.g. 101, 185, 222-227).

**Recommendation:** extract a `TemplateRenderer` (compile/cache) and a transport factory
(`EMAIL_TRANSPORT` token, one class per provider), leaving `EmailService` as a thin domain catalog.
Type the `catch` as `error: unknown` and narrow.

### 13. [CP3] `custom-exceptions.ts` shadows the built-in NestJS exceptions (same names)

**Location:** `src/common/exceptions/custom-exceptions.ts:1-119`

**Why it's a problem:** the file redefines `UnauthorizedException`, `ForbiddenException`,
`NotFoundException`, `ConflictException`, `BadRequestException`, etc. — names that already exist in
`@nestjs/common`, imported in ~68 files. An accidental `import` from `@nestjs/common` would silently
produce a differently-shaped response body. Internal inconsistency too: `BadRequestException` sets
`errorCode` where the others set `error`.

**Recommendation:** either (a) keep the built-in exceptions and let `AllExceptionsFilter` normalize
the body (it already inspects `errorCode`/`error`), or (b) rename the custom classes (e.g.
`AppNotFoundException`) to remove the ambiguity.

### 14. [CP10] The audit log is manual event dispatch, coupled into every write path

**Location:** `registration.service.ts:66`; `auth-session.service.ts:47,55,119,241`;
`otp-login.service.ts:107,129`; `password.service.ts:50,109,177`; + `audit.interceptor.ts`

**Why it's a problem:** every domain service injects `AuditService` and calls `auditService.log(...)`
inline at each state change — a manual N-to-1 dispatch scattered across the codebase. The two
mechanisms (inline calls + interceptor) overlap and drift. Adding a cross-cutting reaction (notify,
metrics) means editing every service again.

**Recommendation (pattern):** introduce **domain events** via `@nestjs/event-emitter`. Services emit
`account.registered`, `login.failed`, `password.changed`…; a single `AuditListener` translates events
to rows. Keep the interceptor only for the pure HTTP-CRUD cases.

### 15. [CP10] Audit + email run outside the transaction with no durability (needs an outbox)

**Location:** `registration.service.ts:48-75`; `audit.service.ts:41-63`

**Why it's a problem:** account/profile/role are committed inside `$transaction`, then the
verification send and `auditService.log` run **after** commit; `audit.service.log` swallows every
error ("losing the audit row must not break the request"). If the process dies between commit and the
post-commit work, the security audit row is silently lost and the email never sent, with no retry — a
compliance gap for an audit trail.

**Recommendation (pattern):** **transactional outbox** — write an `outbox` row inside the same
`$transaction` as the account creation; a relay then publishes to the audit table and the mailer
(at-least-once delivery instead of best-effort).

### 16. [CP10] Email/SMS delivery is fire-and-forget, failure only logged, no queue/retry

**Location:** `registration.service.ts:183-189`; `otp-login.service.ts:81-101`; `password.service.ts:63-69`

**Why it's a problem:** every send does `if (!result.success) this.logger.error(...)` and moves on — a
transient SMTP/Twilio blip permanently strands the user (no verification, no reset, no OTP). No queue
dependency (`bull`/`bullmq`) is present.

**Recommendation (pattern):** **queue + worker** (BullMQ) for outbound mail/SMS, with retry + backoff

- dead-letter. Pairs naturally with the outbox above.

### 17. [CP11] No enforced coverage threshold — "honest coverage" is unverifiable

**Location:** `package.json:121-149`

**Why it's a problem:** the Jest config has `collectCoverageFrom: ["**/*.(t|j)s"]` but **no
`coverageThreshold`**, and the glob is not narrowed (it pulls in `*.module.ts`, `dto`, `main.ts`,
generated code), inflating/noising the denominator. CI cannot fail on a coverage regression.

**Recommendation:** add a `coverageThreshold.global` floor and narrow `collectCoverageFrom` (exclude
`**/*.module.ts`, `**/*.dto.ts`, `**/__tests__/**`, `main.ts`, `**/*.spec.ts`).

---

## Findings — severity S4 (Low)

### 18. [CP4] No `trust proxy`; throttle and audit IP keyed on the proxy

**Location:** `src/main.ts:14-37`

**Why it's a problem:** behind a reverse proxy/LB, `req.ip` is the proxy address for all clients. The
auth throttle (10/60s) then becomes a shared bucket (legitimate users lock each other out) and the IP
recorded in audit/refresh-token rows (`auth.controller.ts:349`) is useless.

**Recommendation:** configure an explicit trusted-proxy hop count (`app.set('trust proxy', 1)` or the
deployment-correct value). Do not set it to `true` blindly (that would allow throttle bypass via
`X-Forwarded-For` spoofing).

### 19. [CP5] Server-class Prisma errors reported as 400

**Location:** `src/common/filters/http-exception.filter.ts:210-256`

**Why it's a problem:** every known Prisma error other than P2002/P2025 is mapped to `BAD_REQUEST`
(line 251), including P2021 (missing table), P2022 (missing column), P2024 (pool timeout), P2010 (raw
query failed). These are server faults: they should be 500 (and Sentry-reported via the `status >=
500` branch, line 129), not 400.

**Recommendation:** classify infrastructure codes (P2010, P2021, P2022, P2023, P2024, P2026) as 500;
keep true client-input codes (P2000, P2003, P2011, P2012, P2013) as 400.

### 20. [CP9] Dead entry in the Prisma error map

**Location:** `src/common/filters/http-exception.filter.ts:216-221` vs `:243`

**Why it's a problem:** the P2025 branch returns early (404) at line 216, but the `errorMessages` map
still contains `P2025: 'The record to update was not found'` (line 243), now unreachable.

**Recommendation:** remove the `P2025` map entry.

### 21. [CP9] The `http://localhost:3000` default is repeated across the codebase

**Location:** `email.service.ts` ×3 (239, 284, 308); `configuration.ts` ×2; `users.service.ts:183`;
`auth-support.service.ts:40`

**Why it's a problem:** the auth module centralized this into `AuthSupportService.frontendUrl()`, but
`UsersService` and `EmailService` re-hardcode the literal.

**Recommendation:** read `app.frontendUrl` once (the default already lives in `configuration.ts:164`)
and drop the `|| 'http://localhost:3000'` at the call sites.

### 22. [CP4] `MustChangePasswordGuard` comment inconsistent with actual order

**Location:** `src/modules/auth/guards/must-change-password.guard.ts:10-13`

**Why it's a problem:** the comment says it "runs AFTER JwtAuthGuard and PermissionsGuard," but the
registration order makes it run before `PermissionsGuard`. No security impact (it only needs
`request.user` and returns `true` when no user), but the comment is misleading.

**Recommendation:** fix the comment, or move the registration into `AuthzModule` after
`PermissionsGuard` if the documented order is desired.

### 23. [CP3] `console.*` used instead of the framework logger

**Location:** `db-transport.ts:51`; `winston.config.ts:65`; `sentry.config.ts:11,16,22,26,51,76`; `main.ts:176`

**Why it's a problem:** the checkpoint requires the framework logger. The db-transport/winston cases
are partly defensible (avoiding a logging loop / logger not yet built), but `sentry.config.ts` and the
`main.ts` bootstrap should use the Nest/Winston logger.

**Recommendation:** use the Nest/Winston logger in `sentry.config.ts` and `main.ts`; for the two
logging-internal spots, keep `console` only as a last resort and comment why.

### 24. [CP10] Strategy pattern: SMS good, storage degenerate

**Location:** `sms.module.ts:22-40` (good) vs `storage.module.ts:16-28`

**Why it's a problem:** SMS implements the strategy well (token `SMS_PROVIDER`, env selection, Twilio
impl + `null-sms.provider.ts` fallback). Storage reuses the shape but ships a single `s3` case that
`throw`s otherwise, with a comment claiming "local / cloudinary / azure are drop-ins" that don't
exist, and no null/local fallback.

**Recommendation:** trim the aspirational comment, or provide a `local`/`null` provider.

### 25. [CP11] Test configuration gaps

**Location:** `package.json:132-134`; `test/jest-e2e.json:9-11`; the `test:e2e` script

**Why it's a problem:** (a) `isolatedModules: true` + `diagnostics: false`: type errors do not fail
the tests (correctness relies solely on the separate `typecheck` script); (b) `test:e2e` uses
`--passWithNoTests`: if the e2e testRegex stops matching, the suite passes green with zero tests.

**Recommendation:** ensure `npm run typecheck` is a required CI gate; drop `--passWithNoTests` from
e2e or assert a minimum test count.

### 26. [CP11] Refresh-token reuse detection covered only at unit level

**Location:** `auth-session.service.spec.ts:193`; `test/auth.e2e-spec.ts`

**Why it's a problem:** the theft/revoke-all branch is unit-tested, but the e2e stops at rotation +
logout-revocation; it never replays a rotated cookie to prove whole-account revocation through the
real HTTP + DB path.

**Recommendation:** add one e2e case — rotate once, re-present the old refresh cookie, assert 401 and
that all sessions are revoked.

---

## Verified and correct (no action)

- **Deny-by-default is real:** `PermissionsGuard` rejects any route with no authorization metadata
  (`permissions.guard.ts:72-76`). Global `JwtAuthGuard` registered ahead of the authz guards.
- **`@Public()` hygiene:** every `@Public()` is on a genuinely pre-auth endpoint (login/register/
  refresh/verify/reset/otp, health). No admin/data route exposed by mistake.
- **All admin surfaces are explicitly guarded** (users, roles, permissions, logs, audit).
- **IDOR / ownership** correctly enforced for files: `@CheckOwnership` + `OwnershipGuard` → 404 if
  missing, 403 if non-owner; missing resolver = 500, never silent-allow (`ownership.guard.ts:57-65`).
- **Atomic refresh-token rotation** + reuse/theft detection revoking all sessions
  (`auth-session.service.ts:137-216`). **Password reset** single-use/expiring + refresh-token
  revocation. **OTP** capped at 5 attempts + expiry. **Anti-enumeration timing parity** at login
  (dummy bcrypt hash).
- **Single global exception filter** with a consistent body (`statusCode/timestamp/path/method/
message/errorCode/requestId`), stack traces limited to development.
- **Logging pipeline:** S3 upload of rotated files (`winston.config.ts:61-66`), a secured download
  endpoint (`logs:read` permission, 300s presigned URL, validated prefix), archival + purge crons
  > 30 days with indexed columns.
- **Tests:** unit specs exercising real logic (real branches), e2e covering register → verify →
  login → refresh → logout → change-password → OTP → reset + lockout, plus the RBAC 403 and
  ownership 403/404 paths.
- **Central i18n resolver + safe fallback** (`translate.util.ts:16-27`, `I18nModule.forRoot`).

---

## Recommended remediation order

Security and data integrity first, then by leverage (fix the layer that makes later fixes cheaper):

1. **Redact secrets in logs** (findings 1 + 2, CP5/CP3) — one centralized redaction function fixes
   both; top priority because secrets are already persisted.
2. **Opaque message on generic 500s** (6) and **400/500 classification of Prisma errors** (19) —
   stops internal leakage and realigns Sentry monitoring.
3. **Delete the dead Prisma util** (4) and **converge both S3 clients onto `StorageProvider`** (3) —
   removes divergent sources of truth; do this before any log/error refactor.
4. **i18n for mail/SMS bodies** (5) and **service exceptions** (7) — the same `t()` mechanism extended
   everywhere.
5. **Split `UsersService` / `EmailService`** (11, 12) and **factor out the SUPER_ADMIN guard** —
   shrinks the CP8/CP2 finding surface and makes evolution safer.
6. **Log correlation** (8), **paginate the roles/permissions lists** (9), **short RBAC cache** (10) —
   performance and observability.
7. **Patterns:** domain events + outbox + mail/SMS queue (14, 15, 16) — a structuring effort to plan,
   not urgent.
8. **Hardenings:** `trust proxy` (18), coverage threshold (17), CI typecheck/e2e gates (25), e2e
   refresh-replay (26), assorted cleanups (13, 20, 21, 22, 23, 24).

---

## Skills to improve (optional)

- **Cross-cutting sanitization:** centralize redaction in a Winston `format` rather than in the
  filter — a "logging pipeline" pattern rather than case-by-case defense.
- **Single source of truth:** a DRY reflex on abstractions (S3, Prisma errors, frontend URL).
- **End-to-end i18n:** cover template bodies and service exceptions, not only subjects and the auth
  module.
- **Event-driven patterns:** domain events + outbox + queue to decouple side effects (audit, mail)
  from the business path.
