# Next.js Frontend Review

- **Date:** 2026-07-14
- **Reviewer:** Claude (nextjs-frontend-review skill)
- **Scope:** full repository on branch `main`
- **Method:** 13-checkpoint scan — locate candidates by search, then confirm by reading each file, its `'use client'` boundary, and its callers. Grep hits are leads, not verdicts.

## Overview

This is a well-architected starter template whose **client-side layers are genuinely strong**: a typed abstract `HttpClient` with correct single-flight token refresh, service **contract interfaces**, a DTO/Response/**Mapper** anti-corruption boundary, a severity-based error taxonomy, a query-key factory, an SSR-safe QueryClient, and compile-time-checked i18n keys. Enums are used for fixed sets (`ErrorSeverity`, `ErrorCategory`, `OAuthProvider`, `EventsKey`).

The weaknesses cluster where "Next.js production-ready" is actually judged: **the App Router server model, SEO, and caching**. The app is architected like a client SPA that happens to run on Next — auth, data, and route protection are all client-side. Recurring themes: (1) one hard **runtime bug** (a Server Component invoking a client-only hook); (2) **SEO is thin and the two locales collapse to one non-indexable URL**; (3) the elaborate error taxonomy has **no production sink** and persists stacks to `localStorage`; (4) **magic route strings** are scattered across 13 files; (5) **no tests exist**.

## Checkpoint summary

| #   | Checkpoint                                 |        Status        | Max severity |
| --- | ------------------------------------------ | :------------------: | :----------: |
| 1   | Project structure & layering               | ⚠️ Pass with remarks |      🟢      |
| 2   | Server/Client boundaries & rendering model |       ❌ Fail        |      🔴      |
| 3   | Data fetching & caching                    | ⚠️ Pass with remarks |      🟡      |
| 4   | State management (Zustand / React)         | ⚠️ Pass with remarks |      🟡      |
| 5   | Authentication & route protection          |       ❌ Fail        |      🟠      |
| 6   | Error handling & boundaries                |       ❌ Fail        |      🟠      |
| 7   | SEO & metadata                             |       ❌ Fail        |      🟠      |
| 8   | Internationalization (i18n)                |       ❌ Fail        |      🟠      |
| 9   | Forms & validation                         | ⚠️ Pass with remarks |      🟡      |
| 10  | Performance & bundle                       |       ✅ Pass        |      🟢      |
| 11  | Tooling, types & tests                     |       ❌ Fail        |      🟠      |
| 12  | Component & page file hygiene              | ⚠️ Pass with remarks |      🟡      |
| 13  | Enums & constants for fixed values         |       ❌ Fail        |      🟠      |

**Tally: 1 ✅ / 5 ⚠️ / 7 ❌**

---

## Findings

### 🔴 S1 — Critical

#### 1. Server Component calls a client-only hook — the login page crashes at render `[CP2]`

- **Location:** `src/app/[locale]/(auth)/login/page.tsx:6-7`

```tsx
export default function LoginPage() {
  const t = useText('auth');   // useText is 'use client'; this file has no 'use client'
```

- **Why it's a problem:** `src/lib/shared/useText.ts` is marked `'use client'`. `login/page.tsx` has **no** `'use client'` directive, so it renders as a Server Component. Invoking a client-boundary function from the server throws _"cannot call a client function from the server"_ — the route fails to render. It is the only page that does this (grep confirms all sibling auth pages are fine), which suggests it is not currently exercised.
- **Recommendation:** either add `'use client'` at the top of the file, or use next-intl's server API:

```tsx
import { getTranslations } from 'next-intl/server';
export default async function LoginPage() {
  const t = await getTranslations('auth');
```

### 🟠 S2 — High

#### 2. Both locales collapse to one non-indexable URL `[CP7]`

- **Location:** `src/proxy.ts:3-8`

```ts
export default createMiddleware({
  locales: ['en', 'fr'],
  localePrefix: 'never',
  localeDetection: false,
});
```

- **Why it's a problem:** with `localePrefix: 'never'` + `localeDetection: false`, `en` and `fr` share a single URL. Search engines only ever index whatever the default renders, and `hreflang` alternates are impossible — the French site is effectively invisible to search. For a bilingual template this defeats i18n SEO.
- **Recommendation:** use `localePrefix: 'as-needed'` (or `'always'`) so each locale is independently addressable (`/fr/...`), then emit `alternates.languages` per route.

#### 3. No `metadataBase`, static unlocalized metadata, no per-route metadata/sitemap/robots `[CP7]`

- **Location:** `src/app/[locale]/layout.tsx:13-16`

```ts
export const metadata: Metadata = {
  title: 'myApp',
  description: 'A production-ready Next.js application',
};
```

- **Why it's a problem:** a single hardcoded English `title`/`description` applies to every route and never flows through i18n. No `metadataBase` (any future OG/Twitter/canonical URL resolves against the wrong origin), no per-route `generateMetadata`, no `alternates.languages` (hreflang), no `openGraph`/`twitter`, no `app/sitemap.ts`, no `app/robots.ts`. Good: `<html lang={locale}>` and `generateStaticParams` are present.
- **Recommendation:** set `metadataBase` in the root layout; add `generateMetadata({ params })` per route pulling localized title/description from the catalog; add `sitemap.ts` + `robots.ts`.

#### 4. Error messages are hardcoded to French regardless of locale, and two helpers disagree `[CP8]`

- **Location:** `src/lib/api/responseMessages.ts:7-8` vs `src/lib/errors/errorClassifier.ts:28-29`

```ts
// responseMessages.ts — French FIRST, always:
(data.messageFR as string) ?? (data.message as string) ?? …
// errorClassifier.ts — opposite order:
(responseData?.message as string) ?? (responseData?.messageFR as string) ?? …
```

- **Why it's a problem:** an English user sees French error text, and the two code paths that surface API errors order the fields oppositely, so the same error can display differently depending on which path renders it. Neither consults the active locale.
- **Recommendation:** resolve the message from the current locale (`useLocale()` / request locale) with a single shared helper; drop the hardcoded language preference.

#### 5. Protected routes are gated client-side only — UX, not security `[CP5]`

- **Location:** `src/components/auth/ProtectedRoute.tsx:11-20`

```tsx
useEffect(() => {
  if (!isAuthReady) return;
  if (!isAuthenticated) { router.push('/login'); return; }
  …
}, [isAuthReady, isAuthenticated, user, router]);
```

- **Why it's a problem:** the guard runs in a client `useEffect`, so the protected page's JS is shipped and briefly rendered before the redirect fires. Because auth lives entirely client-side (token in `sessionStorage`, `me()` on mount), authed pages can never be server-rendered with the user — every protected route is spinner-then-hydrate. This is UX gating, not access control.
- **Recommendation:** gate in `proxy.ts`/middleware or in a Server Component via `redirect()` (reading an httpOnly refresh cookie) so unauthenticated users never receive the protected payload.

#### 6. The error-log pipeline has no production sink `[CP6]`

- **Location:** `src/lib/errors/errorLogger.ts:75-85`

```ts
private static sendToMonitoring(logEntry: ErrorLogEntry): void {
  // TODO: integrate with Sentry or a similar service
  console.debug('[ErrorLogger] Would send to monitoring:', logEntry);
}
```

- **Why it's a problem:** the whole `AppError`/severity/category taxonomy — the most sophisticated part of the codebase — terminates at `console` in production. No errors are actually reported anywhere.
- **Recommendation:** wire a real sink (Sentry/etc.) in `sendToMonitoring`, mapping `ErrorSeverity` → level and `ErrorCategory` → tags.

#### 7. Error stacks are persisted to `localStorage` `[CP6]`

- **Location:** `src/app/global-error.tsx:20-28` and `src/lib/errors/errorLogger.ts:63-73`

```ts
localStorage.setItem('global_error', JSON.stringify({ …, stack: error.stack }));
// and: localStorage.setItem('app_error_logs', JSON.stringify(errors.slice(0, 50)));
```

- **Why it's a problem:** full stack traces (and any message content, potentially PII) are written to the device and persist indefinitely, readable by any script on the origin (XSS amplifier). It's also not a real logging strategy.
- **Recommendation:** don't persist stacks client-side; send them to the monitoring sink instead. If a local breadcrumb is wanted, store only a redacted digest with a TTL.

#### 8. No test setup at all `[CP11]`

- **Location:** `package.json` (no `test` script, no runner, no Testing-Library)
- **Why it's a problem:** a "production-ready" template ships zero tests despite having ideal testable seams — the `IAuthService` contract, `AuthMapper`, `classifyError`, and the hooks. The single best affordance the architecture created is unused.
- **Recommendation:** add Vitest + React Testing-Library for units (`classifyError`, `AuthMapper`, `TokenManager`, `queryKeys`) and Playwright for one critical e2e path (login → protected route).

#### 9. Route path literals are scattered across 13 files `[CP13]`

- **Location:** `useLogin.ts`, `useRegister.ts`, `useLogout.ts`, `useVerification.ts`, `useOAuthCallback.ts`, `ProtectedRoute.tsx`, `Sidebar.tsx`, `LoginForm.tsx`, `SignupForm.tsx`, `ForgotPasswordForm.tsx`, `ResetPasswordForm.tsx`, `page.tsx`, `verify-account/page.tsx`

```ts
router.push('/dashboard');
router.push('/login');
router.push('/verify-account');
router.push(`/verify-account?email=${encodeURIComponent(variables.email)}`);
```

- **Why it's a problem:** the same routes are hardcoded ~26 times across 13 files. A rename or typo breaks silently in many places, and parameterized routes are built inline.
- **Recommendation:** centralize in a `routes` module (`as const` map or enum), with builders for parameterized routes: `ROUTES.verifyAccount(email)`. Import everywhere.

### 🟡 S3 — Medium

#### 10. Global `staleTime: 0` defeats the cache `[CP3]`

- **Location:** `src/providers/ReactQueryProvider.tsx:64`

```ts
queries: { staleTime: 0, gcTime: 5 * 60 * 1000, … }
```

- **Why it's a problem:** every query is stale on arrival and refetches on each mount. As a base-template default, every consumer inherits refetch thrash. Good: the SSR-safe client creation (`:79-90`) and severity-based `throwOnError` are correct.
- **Recommendation:** set a sensible default `staleTime` (e.g. 30–60s) and override per-query where freshness matters.

#### 11. Next.js server data layer is entirely bypassed `[CP3]`

- **Location:** architectural (`services/*` on axios + React Query; no `fetch` caching or route segment config anywhere)
- **Why it's a problem:** no `revalidate`, ISR, `fetch` cache, or `export const dynamic/revalidate` is used even where data is public/server-renderable. The framework's caching story is unused.
- **Recommendation:** fetch public/SEO-relevant data in Server Components with `fetch` cache/`revalidate`; keep React Query for interactive client data.

#### 12. Global `window` CustomEvent bus for modal state `[CP4]`

- **Location:** `src/lib/utils/eventDispatcher.ts` + `src/lib/shared/useModal.ts:31-44`
- **Why it's a problem:** modal open/close is routed through `window.dispatchEvent`/`addEventListener` when Zustand is already in the stack. It's untyped at the routing layer (string event names), invisible to React DevTools, SSR-unsafe (`window`), and bypasses React's data flow.
- **Recommendation:** model modal state as a small Zustand slice or React context.

#### 13. The same error surfaces twice (toast + inline) `[CP6]`

- **Location:** `src/providers/ReactQueryProvider.tsx:41-60` (MutationCache toast) + `src/components/auth/LoginForm.tsx:60-64` (inline box)
- **Why it's a problem:** a non-AUTH mutation error (e.g. a 422) fires both a global toast and an inline form message. There's no single source of truth for where a given error class renders.
- **Recommendation:** decide per error category — field/validation errors inline, everything else via toast — and set `meta.silent` on mutations that render their own error.

#### 14. Hardcoded user-facing strings bypass the i18n catalog `[CP8]`

- **Location:** `src/components/layout/Sidebar.tsx:9-29` (`'Dashboard'`, `'Analytics'`, `'Users'`, `'Settings'`), `src/components/auth/LoginForm.tsx:29,42` (`Email`, `Password`), dashboard copy
- **Why it's a problem:** despite the type-safe i18n system, much visible copy is hardcoded English and won't translate.
- **Recommendation:** route all visible strings through `useText`/`useTranslations`.

#### 15. Form errors are not wired for accessibility `[CP9]`

- **Location:** all auth forms (e.g. `src/components/auth/LoginForm.tsx:37,57`) — no `aria-invalid`/`aria-describedby` anywhere in `src/components`

```tsx
{
  errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>;
}
```

- **Why it's a problem:** the error `<p>` isn't associated with the input, so screen readers don't announce it and the field isn't marked invalid.
- **Recommendation:** add `aria-invalid={!!errors.email}` on the input and `aria-describedby="email-error"` linked to the message's `id` (plus `role="alert"`).

#### 16. Re-declared `z.infer` types in components duplicate the canonical exports `[CP12]`

- **Location:** `ForgotPasswordForm.tsx:13`, `SignupForm.tsx:15`, `ResetPasswordForm.tsx:14`

```ts
type ResetPasswordInput = z.infer<typeof resetPasswordSchema>; // authValidations already exports ResetPasswordFormValues
```

- **Why it's a problem:** `authValidations.ts:54-58` already exports these inferred types. Re-declaring them in view files creates two names for one shape and drifts on schema change.
- **Recommendation:** import `ResetPasswordFormValues` etc. from `@/lib/validations/authValidations`.

#### 17. Inline navigation config inside a component `[CP12]`

- **Location:** `src/components/layout/Sidebar.tsx:9-29` — `menuItems` array (titles + hrefs + icons)
- **Why it's a problem:** static nav data (also hardcoded English, also raw route literals) lives inside the view. It mixes config with rendering and can't be reused/localized.
- **Recommendation:** move to a `constants`/`config` module with localized titles and `ROUTES.*` hrefs.

#### 18. Bare HTTP status codes as magic numbers `[CP13]`

- **Location:** `src/lib/errors/errorClassifier.ts:5,8,14`, `src/core/http/httpClient.ts:97`, `src/lib/api/responseMessages.ts:28`

```ts
if (status === 401 || status === 403) return ErrorCategory.AUTH;
if (error.response?.status !== 401 || original._retry …) …
```

- **Why it's a problem:** `401`/`403`/`400`/`500` are repeated literals; intent isn't legible and a change isn't single-sourced.
- **Recommendation:** an `HttpStatus` enum/const (`HttpStatus.UNAUTHORIZED`).

#### 19. Mapper casts through `Record<string, unknown>` with no runtime validation `[CP11]`

- **Location:** `src/services/auth/mappers/authMapper.ts:7-22`

```ts
id: raw.id as string, email: raw.email as string, …
```

- **Why it's a problem:** untrusted API data enters the typed domain via `as` assertions; a shape change surfaces as an undefined at a random call site, not at the boundary. Zod is already a dependency.
- **Recommendation:** validate the API response with a Zod `safeParse` in the mapper.

#### 20. Auth init effect isn't idempotent under StrictMode `[CP5]`

- **Location:** `src/hooks/auth/useAuthInitializer.ts:11-59`
- **Why it's a problem:** the mount effect fires `authService.me()` with no in-flight guard, so React StrictMode double-invokes it in dev (two `me()` calls on boot).
- **Recommendation:** guard with a ref (`if (startedRef.current) return`).

### 🟢 S4 — Low

#### 21. Structural drift & dead code `[CP1]`

- Dual meaning of "utils": both `src/lib/utils.ts` **and** `src/lib/utils/` exist.
- Dead re-export shim: `src/lib/react-query.tsx:1-3` re-exports the provider "for backwards compatibility" in a fresh project.
- Stub page shipped and routable: `src/app/[locale]/test/page.tsx` → `<div>Test Page</div>`.
- File-naming drift: `stores/auth.store.ts` (dotted) vs `services/auth/authService.ts` (camel).
- Hooks split across homes: feature hooks in `hooks/` but `useModal`/`useText` in `lib/shared/`.
- **Recommendation:** collapse to one `utils` home, delete the shim and the test page, pick one naming convention, and keep hooks under `hooks/`.

#### 22. Magic duration literal `[CP13]`

- **Location:** `src/components/auth/ResetPasswordForm.tsx:37` — `setTimeout(() => router.push('/login'), 2000)`
- **Recommendation:** name it (`REDIRECT_DELAY_MS`) in a constants module. (Good example already in the repo: `const TWO_MINUTES = 2 * 60 * 1000` in `httpClient.ts:67`.)

#### 23. Redundant work in ErrorBoundary `[CP6]`

- **Location:** `src/components/errors/ErrorBoundary.tsx:33,37` — `classifyError` runs in both `getDerivedStateFromError` and `componentDidCatch`.
- **Recommendation:** classify once and reuse.

#### 24. Array-index keys (acceptable here, noted) `[CP10]`

- **Location:** `dashboard/page.tsx:82,116,139` and `VerificationCodeInput.tsx:79` use `key={i}`.
- **Why it's fine:** the lists are static and never reorder. Flagged only so the pattern isn't copied to dynamic lists. Otherwise CP10 is clean: `next/font` used, no raw `<img>`, `reactStrictMode: true`, no heavy client libs.

---

## Recommended remediation order

1. **Fix the crash (S1 #1)** — add `'use client'` (or the server translations API) to the login page. One line, unblocks the route.
2. **Correctness of user-facing text (S2 #4)** — make error messages locale-aware and reconcile the two helpers.
3. **Security posture (S2 #5, #6, #7)** — move auth gating server-side; wire a real error sink; stop persisting stacks to `localStorage`.
4. **SEO (S2 #2, #3)** — switch `localePrefix`, set `metadataBase`, add `generateMetadata` + sitemap/robots. Highest external-value fix once correctness is done.
5. **Leverage fix (S2 #9, S3 #18, S4 #22)** — introduce `routes` + `HttpStatus` + named durations constants; this single change cleans up 13 files and makes later edits safe.
6. **Tests (S2 #8)** — stand up Vitest + one Playwright flow; every later change gets cheaper.
7. **The rest (S3/S4)** — caching defaults, modal store, a11y wiring, type de-duplication, structural cleanup.

## Skills to improve

- **SEO/metadata & App Router server model** — the recurring gap (CP2, CP5, CP7).
- **i18n discipline** — locale-aware messages and no hardcoded copy (CP8).
- **Constants/enums hygiene** — routes, status codes, durations single-sourced (CP13).
