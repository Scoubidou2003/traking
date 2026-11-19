# Admin & system-user hardening

Privileged accounts (role rank ≥ `ADMIN`) and the platform control plane
(`SYSTEM_ADMIN`) get four extra layers of protection on top of the normal
password + refresh-rotation flow. 2FA is **opt-in by default** — set
`MFA_REQUIRED_FOR_PRIVILEGED=true` to force it on privileged roles. The other
three are always on.

| Measure                     | What it does                                                                     | Where                                            |
| --------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------ |
| **2FA (email / TOTP)**      | Opted-in (or forced) logins must pass an emailed or authenticator-app code.      | `auth/mfa*`, `MfaService`                        |
| **Step-up re-auth**         | The most sensitive mutations require a fresh re-auth within a short window.      | `@StepUp()`, `StepUpGuard`, `POST /auth/step-up` |
| **No self/peer escalation** | Nobody can grant a role at or above their own rank; `SYSTEM_ADMIN` is seed-only. | rank model in `UsersService`                     |
| **Session hardening**       | Shorter refresh TTL for privileged sessions; optional SYSTEM IP allowlist.       | `AuthSupportService`, `SystemIpAllowlistGuard`   |

---

## 1. Two-factor authentication

**Who:** off for everyone by default; any user may opt in. With
`MFA_REQUIRED_FOR_PRIVILEGED=true`, accounts at role rank ≥ `STAFF` are forced
and cannot disable it.

**Methods:**

- **`EMAIL` (default)** — a 6-digit code is mailed when one is needed
  (`MFA_EMAIL_CODE_TTL_MINUTES`, default 10). Only its sha256 is stored, it is
  bound to a purpose (sign-in vs step-up), and 5 wrong guesses burn it. A forced
  user who never opted in is challenged this way, so no enrolment is ever
  needed at sign-in.
- **`TOTP` (authenticator app)** — opt-in upgrade. The secret is AES-256-GCM
  encrypted at rest with `MFA_ENCRYPTION_KEY`, so a DB dump alone does not yield
  working codes. It stays pending (email keeps working) until the first code
  confirms it.

### Login flow (frontend)

`POST /auth/login` returns **one of two** shapes:

```jsonc
// Normal (no MFA):
{ "accessToken": "…", "user": { … } }

// MFA required:
{ "mfaRequired": true, "mfaMethod": "EMAIL", "mfaToken": "…" }  // short-lived (5 min)
```

When `mfaRequired` is returned, ask for the 6-digit code — for `EMAIL` it has
just been mailed; for `TOTP` it is in the authenticator app — and call
`POST /auth/login/mfa { mfaToken, code }` to get the session
(`{ accessToken, user }` + refresh cookie). `POST /auth/login/mfa/resend
{ mfaToken }` mails a new code and invalidates the old one (EMAIL only,
3/min).

The `mfaToken` carries a `purpose` claim and is rejected everywhere a normal
bearer token is expected — it can only be spent at `/auth/login/mfa*`.

### Managing your own MFA (authenticated)

| Method | Route                                | Notes                                                         |
| ------ | ------------------------------------ | ------------------------------------------------------------- |
| GET    | `/auth/mfa`                          | `{ enabled, method, required }`.                              |
| POST   | `/auth/mfa/email/enable`             | Turns 2FA on with emailed codes.                              |
| POST   | `/auth/mfa/enroll`                   | Starts authenticator enrolment → `{ secret, otpauthUrl }`.    |
| POST   | `/auth/mfa/verify-enroll` `{ code }` | Confirms it; 2FA is on and the method becomes `TOTP`.         |
| POST   | `/auth/mfa/switch-to-email`          | Drops the authenticator, back to email. **Requires step-up.** |
| POST   | `/auth/mfa/disable`                  | **Requires step-up.** Refused (400) when policy forces 2FA.   |

---

## 2. Step-up re-authentication

Some operations are protected by `@StepUp()`. Calling one without a fresh
step-up token returns **403** with `errorCode: "STEP_UP_REQUIRED"`.

To obtain one: `POST /auth/step-up { password, code? }`. `code` is required
when 2FA applies to the account — from the authenticator app, or, for the
`EMAIL` method, the code mailed by `POST /auth/step-up/send-code`. On success a short-lived `stepup` cookie is set
(`STEP_UP_TTL_MINUTES`, default 10). Retry the original request — the cookie
rides along automatically.

**Protected today:** feature-flag mutations, tenant mutations, disabling
MFA and switching from an authenticator app back to email. Add it to any route with the decorator:

```ts
@StepUp()
@RequirePermissions('something:manage')
@Post()
doSensitiveThing() { … }
```

Frontend pattern: on a `403 STEP_UP_REQUIRED`, prompt for password (+ code),
`POST /auth/step-up`, then replay the request.

---

## 3. No self / peer escalation (two-person rule)

Authority is rank-based (`SYSTEM_ADMIN=100 > SUPER_ADMIN=80 > ADMIN=60 >
USER=10`). `UsersService` enforces:

- You can only manage a user whose max role rank is **strictly below** yours.
- You can only grant a role whose rank is **below** yours — so no one can
  elevate themselves or a peer to their own level.
- `SYSTEM_ADMIN` is **never** grantable through the API. The first (and any)
  system admin is provisioned by the seed as a break-glass step
  (`INITIAL_SYSTEM_ADMIN_EMAIL` / `_PASSWORD`, or the base default
  `sysadmin.kaeyros2024@yopmail.com` when unset), keeping the control plane off
  the normal role-assignment path.

### First-login credential change

Both seeded admins land with `mustChangePassword=true` and are locked into the
`POST /auth/change-initial-password` loop. That route also accepts an **optional
`newEmail`** so an operator can replace the shared base default email
(`admin.kaeyros2024@yopmail.com` / `sysadmin.kaeyros2024@yopmail.com`) with their
own in the same call. The email change is honoured **only** while the account
still carries one of those base defaults — once personalised (or on any account
seeded with a custom email), `newEmail` is rejected with `400`. Base defaults
live in `src/common/constants/default-admins.ts`.

---

## 4. Privileged session hardening

- **Shorter refresh TTL** — sessions for rank ≥ `ADMIN` use
  `JWT_PRIVILEGED_REFRESH_EXPIRES_IN` (default `1d`) instead of the normal
  `JWT_REFRESH_EXPIRES_IN` (default `7d`), shrinking the theft window.
- **SYSTEM IP allowlist** (optional) — set `SYSTEM_ADMIN_IP_ALLOWLIST` to a
  comma-separated list of IPs / IPv4 CIDRs. When set, `SYSTEM` (platform
  operator) sessions are rejected (403 `IP_NOT_ALLOWED`) from any other address.
  Empty = no restriction; `MEMBER` users are never affected. Requires
  `TRUST_PROXY_HOPS` to be set correctly behind a reverse proxy so the real
  client IP is read.

---

## Environment

```dotenv
# 2FA
MFA_ENCRYPTION_KEY=<32-byte key>          # REQUIRED in staging/production
MFA_REQUIRED_FOR_PRIVILEGED=false         # true = force 2FA on rank >= STAFF
MFA_EMAIL_CODE_TTL_MINUTES=10
# Step-up
STEP_UP_TTL_MINUTES=10
# Session hardening
JWT_PRIVILEGED_REFRESH_EXPIRES_IN=1d
SYSTEM_ADMIN_IP_ALLOWLIST=                 # optional, e.g. 203.0.113.5,10.0.0.0/8
# Seeded admins — blank falls back to the base defaults in
# src/common/constants/default-admins.ts (admin.kaeyros2024@yopmail.com /
# sysadmin.kaeyros2024@yopmail.com, password from INITIAL_SYSTEM_ADMIN_PASSWORD or printed once by the seed)
INITIAL_SUPER_ADMIN_EMAIL=
INITIAL_SUPER_ADMIN_PASSWORD=
INITIAL_SYSTEM_ADMIN_EMAIL=
INITIAL_SYSTEM_ADMIN_PASSWORD=
```
