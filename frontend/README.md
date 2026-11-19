> **HexaTrace** — ce dossier est l'application complète (pages + API `/api/v1`).
> Démarrage, tests et mise en production : voir le [README à la racine](../README.md)
> et [docs/MIGRATION.md](../docs/MIGRATION.md). La suite de ce fichier décrit le
> socle frontend d'origine.

# Next.js Starter Template

A production-ready Next.js boilerplate with TypeScript, full authentication, error handling, i18n, and consistent architectural patterns — ready to clone and build on.

## Tech Stack

| Layer        | Technology                                  |
| ------------ | ------------------------------------------- |
| Framework    | Next.js 16 (App Router)                     |
| Language     | TypeScript 5.9 (strict)                     |
| UI           | React 19 + shadcn/ui (new-york, zinc)       |
| Styling      | Tailwind CSS v4 (CSS-first, no config file) |
| State        | Zustand 5                                   |
| Server state | TanStack Query 5                            |
| HTTP         | Axios + interceptors                        |
| Forms        | React Hook Form + Zod                       |
| Toasts       | Sonner 2                                    |
| i18n         | next-intl (en / fr)                         |
| Config       | next-runtime-env (runtime env vars) + Zod   |
| Code quality | ESLint + Prettier + Husky (pre-push)        |

---

## Getting Started

### Prerequisites

- Node.js 18+

### Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env and set NEXT_PUBLIC_API_URL

# 3. Start dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables

| Variable              | Description          | Default (non-production)    |
| --------------------- | -------------------- | --------------------------- |
| `NEXT_PUBLIC_API_URL` | Backend API base URL | `http://localhost:3001/api` |

Variables are loaded at **runtime**, not at build time, via
[`next-runtime-env`](https://github.com/expatfile/next-runtime-env). `<PublicEnvScript />`
in the root layout serialises every `NEXT_PUBLIC_*` variable into `window.__ENV`
before app code runs, and `src/lib/env.ts` reads it back through a Zod schema.
The practical effect is **build once, deploy many**: the same image runs in
staging and production, and pointing it at a different API only needs a restart.

Read env vars through `@/lib/env` — never `process.env` directly:

```ts
import { getApiBaseUrl, isDevelopment, isProduction } from '@/lib/env';

const url = getApiBaseUrl(); // resolved at call time
```

To add a variable, extend `publicEnvSchema` in `src/lib/env.ts` and document it
in `.env.example`. Two rules:

- Call `getPublicEnv()` / `getApiBaseUrl()` **inside** a render, request handler
  or event handler — never at module scope. Runtime reads opt the current render
  out of Next's cache, which is only valid within a request context.
- `NODE_ENV` intentionally stays on `process.env` (exported as `isDevelopment` /
  `isProduction` / `isTest`) — it is a build-time constant, not a per-deployment
  value.

Because runtime env forces dynamic rendering, pages are not prerendered at build
time. That already matched this template (authenticated dashboard), but it is the
trade-off runtime env buys you.

---

## Project Structure

```
src/
├── app/
│   ├── globals.css                  # Tailwind v4 CSS-first theme
│   ├── global-error.tsx             # Last-resort error handler (above root layout)
│   └── [locale]/
│       ├── layout.tsx               # Root layout — all providers wired here
│       ├── page.tsx                 # Landing page
│       ├── error.tsx                # Locale-level error page
│       ├── not-found.tsx            # Locale-level 404 page
│       ├── (auth)/                  # Auth route group
│       │   ├── login/
│       │   ├── signup/
│       │   ├── forgot-password/
│       │   ├── reset-password/
│       │   ├── verify-account/
│       │   ├── auth/callback/       # OAuth callback
│       │   ├── error.tsx            # Auth segment error page
│       │   └── not-found.tsx        # Auth segment 404 page
│       └── dashboard/
│           ├── layout.tsx           # Wraps in ProtectedRoute
│           ├── page.tsx
│           ├── error.tsx            # Dashboard segment error page (redirects to login on AUTH)
│           └── not-found.tsx        # Dashboard segment 404 page
│
├── components/
│   ├── auth/                        # Auth forms and guards
│   ├── errors/
│   │   ├── ErrorBoundary.tsx        # React class boundary + useErrorHandler hook
│   │   ├── ErrorFallback.tsx        # Default error UI
│   │   ├── NotFoundFallback.tsx     # Default 404 UI
│   │   └── withErrorBoundary.tsx    # HOC for easy component wrapping
│   ├── layout/                      # Header, Sidebar
│   └── ui/                          # shadcn/ui primitives
│
├── core/
│   ├── http/
│   │   ├── httpClient.ts            # Axios instance with interceptors & token refresh
│   │   └── tokenManager.ts          # Access token in sessionStorage
│   └── types/
│       ├── apiResponse.ts           # ApiResponse, PaginatedResponse, DefaultResponse
│       └── entity.ts                # Base Entity interface { id: string }
│
├── hooks/
│   └── auth/                        # useLogin, useRegister, useLogout, etc.
│
├── lib/
│   ├── api/
│   │   └── responseMessages.ts
│   ├── env.ts                       # Runtime env loading (next-runtime-env + Zod)
│   ├── errors/
│   │   ├── errorTypes.ts            # ErrorSeverity & ErrorCategory enums, AppError interface
│   │   ├── errorClassifier.ts       # Classifies any error into AppError
│   │   └── errorLogger.ts           # Rate-limited logger (console + localStorage + monitoring hook)
│   ├── queryKeys.ts
│   ├── react-query.tsx              # Re-export shim (use @/providers/ReactQueryProvider)
│   ├── shared/
│   │   ├── eventKeys.ts             # Global event name enum (LOGOUT, MODAL)
│   │   ├── modalEventKeys.ts        # Registry of modal event names
│   │   ├── useModal.ts              # Hook — controls modal state locally or via events
│   │   └── useText.ts               # Type-safe useTranslations wrapper
│   ├── toast/
│   │   └── toastService.ts          # Unified Sonner wrapper
│   ├── utils.ts                     # shadcn cn() helper
│   ├── utils/
│   │   ├── eventDispatcher.ts       # window.dispatchEvent wrapper
│   │   └── modalEvents.ts           # ModalEvents.open/close/openWithData
│   └── validations/
│       ├── authValidations.ts
│       └── userValidations.ts
│
├── locales/
│   ├── en/                          # English translations (auth, common, errors)
│   ├── fr/                          # French translations
│   └── types/types.ts               # Typed message keys
│
├── providers/
│   ├── AuthProvider.tsx             # Runs useAuthInitializer, exposes auth context
│   ├── ErrorBoundaryProvider.tsx    # App-level React error boundary
│   └── ReactQueryProvider.tsx       # TanStack Query with QueryCache/MutationCache
│
├── services/
│   └── auth/
│       ├── authApiRoutes.ts
│       ├── authService.ts
│       ├── authService.contract.ts
│       ├── dtos/
│       ├── mappers/
│       └── responses/
│
├── stores/
│   └── auth.store.ts                # Zustand auth store (persisted)
│
└── types/
    └── auth/
        ├── authUser.ts              # AuthUser extends Entity
        └── authProvider.ts
```

---

## Authentication

### Token Strategy

| Token         | Storage                             | Who sets it                    |
| ------------- | ----------------------------------- | ------------------------------ |
| Access token  | `sessionStorage` via `TokenManager` | Frontend (after login/refresh) |
| Refresh token | HTTP-only cookie                    | Backend                        |

### Flow

1. **Login** → `authService.login()` → access token stored, user written to Zustand store + `localStorage` (persisted).
2. **App load** → `useAuthInitializer` runs once: calls `/auth/refresh` to restore session from the HTTP-only cookie → sets `isAuthReady = true`.
3. **API requests** → `httpClient` attaches the access token via a request interceptor.
4. **401 response** → interceptor calls `/auth/refresh`, retries the original request automatically.
5. **Logout** → access token cleared, store reset, persisted storage cleared.

### Route Protection

Wrap any layout with `ProtectedRoute`:

```tsx
// src/app/[locale]/dashboard/layout.tsx
export default function DashboardLayout({ children }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}
```

---

## Error Handling

Three layers of coverage:

### 1. Global (`global-error.tsx`)

Catches catastrophic failures above the root layout (e.g. the layout itself crashing). Renders raw HTML — cannot use shadcn components.

### 2. Route-level (`error.tsx`)

Next.js `error.tsx` files exist at every major segment:

- `[locale]/error.tsx` — locale level
- `[locale]/(auth)/error.tsx` — shows toast for AUTH errors
- `[locale]/dashboard/error.tsx` — redirects to login on AUTH errors

### 3. Component-level (`ErrorBoundary`)

**Wrap a component with the HOC:**

```tsx
export default withErrorBoundary(MyWidget);

// With custom fallback:
export default withErrorBoundary(MyWidget, {
  fallback: (error, reset) => (
    <p>
      Widget failed. <button onClick={reset}>Retry</button>
    </p>
  ),
});
```

**Use `ErrorBoundary` directly:**

```tsx
<ErrorBoundary context={{ segment: 'payments' }}>
  <PaymentForm />
</ErrorBoundary>
```

**Throw into a boundary from async code:**

```tsx
const handleError = useErrorHandler();

const onSubmit = async () => {
  try {
    await submitOrder();
  } catch (err) {
    handleError(err); // throws into the nearest ErrorBoundary
  }
};
```

### Error Classifier

`classifyError(error)` normalises any thrown value into an `AppError`:

```ts
interface AppError {
  message: string;
  status?: number;
  category: ErrorCategory; // NETWORK | AUTH | VALIDATION | NOT_FOUND | SERVER | RUNTIME | UNKNOWN
  severity: ErrorSeverity; // LOW | MEDIUM | HIGH | FATAL
  fieldErrors?: Record<string, string[]>;
  stack?: string;
  digest?: string;
  originalError?: unknown;
}
```

FATAL errors thrown from TanStack Query are automatically propagated to the nearest `ErrorBoundary`.

### Error Logger

`ErrorLogger.log(error, context)` — rate-limited (10/min), writes to console + `localStorage`. Drop-in Sentry integration point in `sendToMonitoring()`.

---

## TanStack Query

`ReactQueryProvider` is configured with:

- **`QueryCache`** — logs and toasts on query errors (skips AUTH errors)
- **`MutationCache`** — logs and toasts on mutation errors (skips AUTH errors)
- **`throwOnError`** — FATAL severity errors are thrown to the nearest `ErrorBoundary`
- **`meta.silent`** — set `{ meta: { silent: true } }` on a query/mutation to suppress automatic toasts
- **`getQueryClient()`** — singleton accessor for use outside React components

```ts
// Suppress automatic error toast for a specific query
useQuery({
  queryKey: ['background-poll'],
  queryFn: fetchStatus,
  meta: { silent: true },
});
```

---

## Modal Event System

Modals can be opened/closed from anywhere in the app without prop drilling.

### 1. Register a modal key

```ts
// src/lib/shared/modalEventKeys.ts
export const ModalEventKeys = {
  CONFIRM_DELETE: 'CONFIRM_DELETE',
  USER_SETTINGS: 'USER_SETTINGS',
} as const;
```

### 2. Listen in the modal component

```tsx
import { useModal } from '@/lib/shared/useModal';
import { ModalEventKeys } from '@/lib/shared/modalEventKeys';

export function ConfirmDeleteModal() {
  const { isOpen, close } = useModal({ eventName: ModalEventKeys.CONFIRM_DELETE });

  return (
    <Dialog open={isOpen} onOpenChange={close}>
      ...
    </Dialog>
  );
}
```

### 3. Trigger from anywhere

```ts
import { ModalEvents } from '@/lib/utils/modalEvents';
import { ModalEventKeys } from '@/lib/shared/modalEventKeys';

// Open
ModalEvents.open(ModalEventKeys.CONFIRM_DELETE);

// Open with data
ModalEvents.openWithData(ModalEventKeys.USER_SETTINGS, { userId: '123' });

// Close
ModalEvents.close(ModalEventKeys.CONFIRM_DELETE);
```

`useModal` also works as a plain local state hook (no `eventName` needed):

```tsx
const { isOpen, open, close } = useModal();
```

---

## State Management

| Concern                 | Tool                                                    |
| ----------------------- | ------------------------------------------------------- |
| Auth user, session      | Zustand (`auth.store.ts`) — persisted to `localStorage` |
| Server data, caching    | TanStack Query                                          |
| UI state (modals, etc.) | `useModal` hook or local `useState`                     |

---

## i18n

Supported locales: `en`, `fr`. Configured via `next-intl`.

Translation files live in `src/locales/{locale}/`:

- `common.json` — shared UI strings
- `auth.json` — auth flow strings
- `errors.json` — error categories, not-found messages, actions

Add a new locale by:

1. Adding a folder under `src/locales/`
2. Adding the locale to `generateStaticParams` in `[locale]/layout.tsx`
3. Adding the locale to `src/proxy.ts`

---

## Tailwind CSS v4

The theme is defined entirely in `src/app/globals.css` using `@theme inline {}`. There is no `tailwind.config.ts`.

- Dark mode: `@custom-variant dark (&:is(.dark, .dark *))`
- CSS variables use full `hsl()` values
- `tailwind-merge` v3 is used for the `cn()` utility

---

## Adding New Features

### New API service

```
src/services/payments/
├── paymentService.ts
├── paymentService.contract.ts
├── dtos/
│   └── createPaymentDto.ts
├── mappers/
│   └── paymentMapper.ts
└── responses/
    └── paymentApiResponse.ts
```

### New hook

```ts
// src/hooks/payments/useCreatePayment.ts
import { useMutation } from '@tanstack/react-query';
import { paymentService } from '@/services/payments/paymentService';

export function useCreatePayment() {
  return useMutation({
    mutationKey: ['payments', 'create'],
    mutationFn: paymentService.create,
  });
}
```

### New Zustand store

```ts
// src/stores/ui.store.ts
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

interface UIState {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
}

export const useUIStore = create<UIState>()(
  devtools(
    set => ({
      sidebarOpen: true,
      toggleSidebar: () => set(state => ({ sidebarOpen: !state.sidebarOpen })),
    }),
    { name: 'UIStore' }
  )
);
```

### New domain type

```ts
// src/types/products/product.entity.ts
import { Entity } from '@/core/types/entity';

export interface Product extends Entity {
  name: string;
  price: number;
}
```

---

## Available Scripts

| Script                 | Description              |
| ---------------------- | ------------------------ |
| `npm run dev`          | Start development server |
| `npm run build`        | Build for production     |
| `npm start`            | Start production server  |
| `npm run lint`         | Run ESLint               |
| `npm run lint:fix`     | Fix ESLint errors        |
| `npm run format`       | Format with Prettier     |
| `npm run format:check` | Check formatting         |
| `npm run type-check`   | TypeScript check         |

Pre-push hooks run `type-check`, `lint`, and `format:check` automatically.

---

## Backend API Requirements

| Endpoint                     | Description                                            |
| ---------------------------- | ------------------------------------------------------ |
| `POST /auth/login`           | Returns user + access token; sets refresh token cookie |
| `POST /auth/register`        | Registers a new user                                   |
| `POST /auth/refresh`         | Refreshes access token using HTTP-only cookie          |
| `POST /auth/logout`          | Clears refresh token cookie                            |
| `GET /auth/me`               | Returns current authenticated user                     |
| `POST /auth/verify-account`  | Verifies account with OTP code                         |
| `POST /auth/forgot-password` | Sends password reset email                             |
| `POST /auth/reset-password`  | Resets password with token                             |

---

## License

ISC
