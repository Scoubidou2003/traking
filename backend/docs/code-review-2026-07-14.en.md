# NestJS Backend Code Review

- **Date:** 2026-07-14
- **Reviewer:** Claude (nestjs-backend-review skill)
- **Scope:** full repository on branch `develop`
- **Method:** map the codebase → locate candidates (ripgrep) → verify by reading (controllers, services, guards, filters, cron jobs, logging pipeline, i18n, tests) → rate by severity across 11 checkpoints.

## Overview

`nestjs-starter` is a very well-built enterprise template. The security posture is strong:
a **deny-by-default** guard (`PermissionsGuard`), refresh-token rotation with reuse detection,
timing-parity anti-enumeration on login, account lockout, fail-fast environment validation,
a `ValidationPipe` with `whitelist`/`forbidNonWhitelisted`, a global exception filter with
header/body sanitization, and broad test coverage (33 unit specs + 8 e2e specs). No critical (S1)
issues were found.

Two recurring themes stand out, both tied to capabilities that are **fully scaffolded but never
wired in**:

1. **Internationalization is dead code.** `nestjs-i18n` is configured, with complete en/fr
   translation files and an `I18nLang` decorator — but there are **zero call sites**. All
   user-facing text (exception messages, Prisma-filter messages, email subjects and bodies) is
   hardcoded English.
2. **The logging pipeline has no retrieval endpoint.** Logs are archived to an S3 bucket and purged
   from the DB by a cron, but the secured streaming/download endpoint for archived logs required by
   checkpoint 3 is missing.

The rest is solid, with a few maintainability remarks (the 858-line `auth.service` deserves a split
and a unit spec).

## Checkpoint summary table

| #   | Checkpoint                              |        Status        | Max severity |
| --- | --------------------------------------- | :------------------: | :----------: |
| 1   | Code structure & modules                |       ✅ Pass        |      🟢      |
| 2   | Module decomposition                    | ⚠️ Pass with remarks |      🟡      |
| 3   | Logging (bucket, endpoint, 30-day cron) |       ❌ Fail        |      🟡      |
| 4   | Guards & access control                 |       ✅ Pass        |      🟢      |
| 5   | Error handling                          | ⚠️ Pass with remarks |      🟡      |
| 6   | Internationalization (i18n)             |       ❌ Fail        |      🟠      |
| 7   | Performance & N+1                       |       ✅ Pass        |      🟢      |
| 8   | Complexity, SoC & decoupling            | ⚠️ Pass with remarks |      🟡      |
| 9   | DRY & KISS                              | ⚠️ Pass with remarks |      🟢      |
| 10  | Recommended patterns                    |       ✅ Pass        |      🟢      |
| 11  | Tests: unit & integration               | ⚠️ Pass with remarks |      🟡      |

**Tally: 4 ✅ / 5 ⚠️ / 2 ❌**

---

## Findings

No critical (S1) findings. Ordered by descending severity.

### 🟠 High

#### 1. The i18n layer is fully scaffolded but never used — all user-facing text is hardcoded English `[CP6]`

**Location:** `src/app.module.ts:41` (setup), `src/i18n/{en,fr}/*.json`,
`src/common/decorators/i18n-lang.decorator.ts` (decorator defined, never imported),
and every missing call site in `src/modules/**` and the exception filter.

```ts
// src/modules/auth/auth.service.ts:103,108,116  — hardcoded messages
throw new UnauthorizedException('Account is disabled');
throw new UnauthorizedException('Please verify your email before logging in');

// src/common/filters/http-exception.filter.ts:215-235 — hardcoded English Prisma messages
P2025: 'The record to update was not found',

// src/modules/email/email.service.ts:242,303,325 — hardcoded email subjects
subject: 'Password Reset Request',
subject: 'Welcome to NestJS Starter',
```

Search confirming the absence of runtime usage:

```bash
$ rg -n "I18nService|I18nContext|i18n\.t|\.translate\(" src --glob '!*.spec.ts'
# → no results (only the decorator definition and config interfaces)
```

**Why it's a problem:** the template advertises i18n as a feature, and a complete fr/en translation
set (`auth.json`, `common.json`, `email.json`) is maintained — yet it is never read. Every error
message, every email subject, and every Handlebars template (`*.hbs`, English-only) ships in English
regardless of the user's locale. The translations will silently drift from the code (they already
do: `auth.json` says the verification code is "exactly 5 digits" while the default length is 6 —
see finding 9). This is both a design flaw (an advertised capability that is non-functional) and a
separation-of-concerns breach (text hardcoded in services).

**Recommendation:**

- Inject `I18nService` (or use `I18nContext.current()`) into services and the exception filter;
  replace literals with keys: `throw new UnauthorizedException(i18n.t('auth.login.accountDisabled'))`.
- Centralize locale resolution in **one** place (the existing `I18nLang` decorator, or the
  account's stored locale for async email/SMS where there is no request context).
- Move email templates to per-locale selection: one `*.hbs` per language (or interpolated i18n
  keys), chosen by the recipient's locale; drop the hardcoded subjects.
- Once wired, add a test that renders an email/error in `fr` and asserts the translated output.

---

### 🟡 Medium

#### 2. No secured streaming/download endpoint for archived logs `[CP3]`

**Location:** absent — no controller serves logs. `src/modules/audit/audit.controller.ts` only
exposes DB audit entries (not application-log archives), and
`src/modules/storage/files/files.controller.ts` only serves user files.

**Why it's a problem:** the logging pipeline archives to S3
(`src/common/logging/winston.config.ts:61-67`) and purges the `Log` table via
`src/modules/jobs/log-archive.job.ts`, but there is no authenticated, role-guarded way for an admin
to retrieve/stream a log archive. During an incident, the operator must reach into the S3 bucket
out of band, bypassing the app's access controls and audit trail. Checkpoint 3 explicitly requires
this endpoint.

**Recommendation:** add a `LogsController` (e.g. `GET /admin/logs/archives` to list,
`GET /admin/logs/archives/:key` to stream), guarded by `@RequirePermissions('logs:read')`,
returning a short-lived presigned URL (the existing `AwsService.getSignedUrl` / storage provider
already supports this) or a direct stream. Log every access to the audit trail.

#### 3. `auth.service.ts` (858 lines) mixes 4 distinct sub-domains `[CP2, CP8]`

**Location:** `src/modules/auth/auth.service.ts` (the largest service in the repo).

**Why it's a problem:** a single service owns session/login, OTP login, registration & email
verification, and password management (reset/change/initial). These are four distinct, cohesive
workflows. At 858 lines, the test surface grows and cross-flow regression risk increases with every
change.

**Recommendation:** split into cohesive services under `AuthModule`:
`AuthSessionService` (validateForLogin, issueTokens, refresh, logout),
`OtpLoginService` (requestLoginOtp, verifyLoginOtp), `RegistrationService`
(register, verifyEmail\*, resendVerification), `PasswordService` (reset/change).
The controller remains the single entry point and delegates.

#### 4. The most critical service — `auth.service.ts` — has no unit spec `[CP11]`

**Location:** `src/modules/auth/auth.service.ts` (no `auth.service.spec.ts`).

**Why it's a problem:** overall coverage is excellent (every other service, guard and pipe has a
spec, plus `test/auth.e2e-spec.ts`). But the most security-sensitive logic — lockout after N
failures, OTP attempt ceiling, refresh-token reuse detection, anti-enumeration parity — is only
proven end-to-end. The error branches (locked account, expired OTP, revoked token with a
replacement chain) warrant unit tests with Prisma mocked.

**Recommendation:** add `auth.service.spec.ts` covering every branch of `validateForLogin`,
`verifyLoginOtp`, `refreshTokens` and `applyPasswordChange`.

---

### 🟢 Low

#### 5. S3 log archives are never purged (no bucket-side retention) `[CP3]`

**Location:** `src/modules/jobs/log-archive.job.ts:52-60`, `src/modules/jobs/audit-archive.job.ts`.

**Why it's a problem:** `LogArchiveJob` does delete the DB rows after archiving, but the
`.jsonl.gz` objects written to the bucket accumulate indefinitely. There is no S3 lifecycle policy
nor a bucket-purge cron. Growing storage cost and an unbounded long-term data surface.

**Recommendation:** configure an S3 lifecycle (expiration) rule on the `archives/logs/` and
`archives/audit-logs/` prefixes, or add a bucket-purge cron; document the chosen retention window.

#### 6. Route `:id` params are not validated (`ParseUUIDPipe` missing) `[CP4]`

**Location:** `src/modules/storage/files/files.controller.ts:74,85`,
`src/modules/users/users.controller.ts:75`, `src/modules/admin/**/*.controller.ts` (`:id` params).

```ts
download(@Param('id') id: string) { ... }   // no format validation
```

**Why it's a problem:** a malformed `:id` reaches Prisma and surfaces through the filter instead of
a clean, early 400. Low impact (ownership/permission guards protect the data), mostly cosmetic and
defensive.

**Recommendation:** `@Param('id', ParseUUIDPipe) id: string` on routes carrying a UUID id.

#### 7. `throw new Error(...)` in services → 500; some Prisma errors mis-mapped `[CP5]`

**Location:** `src/modules/aws/aws.service.ts:57,106,139,169,174`,
`src/modules/email/email.service.ts:91,207`; mapping in
`src/common/filters/http-exception.filter.ts:209-245`.

```ts
throw new Error(`File not found: ${filePath}`);      // aws.service.ts:169 → 500, should be 404
P2025: 'The record to update was not found',          // mapped to 400, semantically 404
```

**Why it's a problem:** bare `Error`s become 500s. For "bucket not configured" or "unsupported
provider" (configuration/programmer errors) that's acceptable, but "File not found" is a _not found_
case that should be a `NotFoundException` (404). Likewise `P2025` (record not found) is mapped to
400 where 404 would be more accurate.

**Recommendation:** use typed `HttpException`s for client cases (`NotFoundException` for File not
found); map `P2025` to 404 in the filter.

#### 8. Minor duplication & dead code (DRY) `[CP9]`

**Location:** `src/modules/auth/auth.service.ts:564-576`, plus repeated patterns across files.

```ts
// requestPasswordReset: resetUrl built then never used (sendPasswordResetEmail rebuilds it)
const resetUrl = `${frontendUrl}/reset-password?token=${raw}`;
...
void resetUrl; // built for the template once phase 5 updates the email helper signature
```

- `findFirst({ where: { email, deletedAt: null } })` repeated 3× in `auth.service.ts`.
- The `configService.get('app.frontendUrl', 'http://localhost:3000')` fallback repeated across
  `auth.service.ts` (×2), `admin-accounts.service.ts`, `email.service.ts` (×3).
- The pagination clamp `Math.min(…, Math.max(1, limit))` repeated across users/audit/admin.

**Why it's a problem:** low risk, but each duplicated pattern is a place a rule can drift. The dead
`resetUrl` misleads the reader.

**Recommendation:** remove the dead `resetUrl`; extract a `findActiveAccountByEmail` helper, a
`frontendUrl()` getter, and a shared `clampPagination(page, limit)` utility.

#### 9. i18n drift: verification code is 6 digits, the translation says "5" `[CP6]`

**Location:** `src/i18n/{fr,en}/auth.json` (`validation.verificationCodeInvalid`) vs
`src/config/configuration.ts:212` (`VERIFICATION_CODE_LENGTH || '6'`).

```json
"verificationCodeInvalid": "Verification code must be exactly 5 digits"
```

**Why it's a problem:** concrete evidence that the translations already drift from the code because
they are not wired in (see finding 1). Once i18n is enabled, this message would be wrong.

**Recommendation:** fix the text (or interpolate `{length}`) and wire up i18n so these keys are
actually rendered.

---

## Passing checkpoints (brief detail)

- **CP1 — Structure ✅:** all business logic lives under `src/modules/`; `common/` holds only
  cross-cutting infrastructure. The `admin/` and `storage/` modules use nested sub-modules, each
  with one controller + one service. Path aliases used throughout.
- **CP4 — Guards & access ✅:** deny-by-default `PermissionsGuard` with an explicit decision table;
  `OwnershipGuard` + resolver registry for anti-IDOR (files); super-admin protections in
  `admin-accounts.service`; stricter throttling on `/auth`; refresh token in an
  httpOnly/secure/sameSite cookie. `@Public()`+`@CurrentUser()` on `/auth/login` is intentional
  (`LocalAuthGuard` populates `request.user`).
- **CP7 — Performance ✅:** every `findMany` over unbounded data is paginated (users, admin, audit);
  reference tables (roles, permissions) are naturally small; no in-loop N+1; comprehensive indexes
  in `prisma/schema.prisma`.
- **CP10 — Patterns ✅ (guidance):** post-commit side effects (email, audit) are correctly
  dispatched **after** transactions, not inside them. Possible improvement: replace the direct
  `authService → auditService`/`emailService` coupling with **domain events** (`EventEmitter2` /
  `@OnEvent`) or a persisted **outbox**, to decouple write flows from notifications and make retries
  reliable.

---

## Recommended remediation order

1. **Wire up i18n (finding 1, + 9).** This is the highest-leverage fix: it makes an advertised
   capability functional and removes hardcoded text from services. Fix the "5 digits" drift along
   the way.
2. **Add the secured log-retrieval endpoint (finding 2)** and bucket retention (finding 5) —
   completes the logging pipeline (CP3).
3. **Add `auth.service.spec.ts` (finding 4)** before refactoring, to lock in behavior.
4. **Split `auth.service` (finding 3)** once the test net is in place.
5. **Cleanups (findings 6, 7, 8):** `ParseUUIDPipe`, typed exceptions / P2025 mapping, and
   de-duplication + removal of the dead `resetUrl`.

## Skills to improve

- **End-to-end i18n** in NestJS (runtime locale resolution, localized emails).
- **Service decomposition** (cohesive modules, domain events).
- **Unit-testing security paths** (error branches, not only the happy path).

---

> Note: `docs/` is **not** gitignored (only `logs`, `.env*` are), so both review files are
> committable — delete them if you prefer to keep them out of the repo.
> The 1:1 French version is available at `docs/code-review-2026-07-14.fr.md`.
