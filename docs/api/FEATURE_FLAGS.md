# Feature Flags & Module Activation

Turn whole modules — or individual sub-features — on and off at runtime, globally
or **for specific test users**, with no redeploy. This is the mechanism for
shipping a feature in **closed beta**: keep it OFF for everyone, then open it to a
handful of test accounts.

It follows the same model as LaunchDarkly / Unleash / OpenFeature, scoped to what
this template needs: a **DB-backed flag registry** + an **evaluation engine** that
resolves a flag for a given user against a **targeting ruleset**.

---

## Concepts

| Term            | Meaning                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Flag**        | A named switch gating a module or feature. `enabled` is its **global default**.                                                       |
| **Key**         | Dot-namespaced identifier. A single segment (`beta`) is a **module**; a dotted key (`beta.new-dashboard`) is a **sub-feature** of it. |
| **Override**    | A per-account row forcing a flag **ON or OFF** for one user, beating the global default. This is the "test users" dimension.          |
| **Kill-switch** | Setting a flag's global default to `false` instantly disables it for everyone (overrides aside).                                      |

### Resolution rules (hierarchy override)

A flag is **ON for a user** only when **it and every ancestor module that exists**
resolve ON. At each level: **the user's override wins; otherwise the global
default applies.**

```
effective(flag, user) =
      resolveSelf(flag, user)
  AND effective(parent, user)   // for each existing ancestor module

resolveSelf(flag, user) = override(flag, user) ?? flag.enabledGlobally
```

Consequences:

- **Module OFF ⇒ all sub-features OFF** — turning `beta` off hides every `beta.*`
  feature, regardless of their own defaults.
- **OFF globally, ON for a user** — `beta.enabled = false` + an override
  `beta → true` for account X means only X sees it. _(Your exact use case.)_
- **Unknown flag ⇒ OFF** — a route gated on a flag that doesn't exist stays
  closed (fail-safe).

The rules live in one pure, unit-tested file:
[`src/modules/feature-flags/feature-flag.evaluator.ts`](../src/modules/feature-flags/feature-flag.evaluator.ts).

---

## Data model

Two tables (`prisma/schema.prisma`):

- **`feature_flags`** — `key` (unique), `description`, `enabled` (global default),
  `isSystem` (seeded flags, undeletable via API).
- **`feature_flag_overrides`** — `(flagId, userId)` unique, `enabled`. Cascade-
  deletes with the flag or the account.

Seeded demo flags (`prisma/seed.ts`, all OFF globally):
`beta`, `beta.new-dashboard`, `beta.ai-assistant`.

---

## HTTP API

Base path: `/{apiPrefix}/v{apiVersion}/features` (default `/api/v1/features`). All routes require a
JWT. Admin routes require the RBAC permissions `features:read` / `features:manage`
(granted to `SUPER_ADMIN` and `ADMIN` by the seed). Mutations are audited.

| Method & path                                         | Auth               | Purpose                                                        |
| ----------------------------------------------------- | ------------------ | -------------------------------------------------------------- |
| `GET /features`                                       | any signed-in user | **Bootstrap** — resolved `{ key: boolean }` map for the caller |
| `GET /features/definitions`                           | `features:read`    | List all flags + override counts                               |
| `POST /features/definitions`                          | `features:manage`  | Create a flag                                                  |
| `PATCH /features/definitions/:key`                    | `features:manage`  | Edit description / toggle global default (kill-switch)         |
| `DELETE /features/definitions/:key`                   | `features:manage`  | Delete a non-system flag                                       |
| `GET /features/definitions/:key/overrides`            | `features:read`    | List a flag's per-user overrides (paginated)                   |
| `PUT /features/definitions/:key/overrides`            | `features:manage`  | Set an override (`{ userId, enabled }`) — upsert               |
| `DELETE /features/definitions/:key/overrides/:userId` | `features:manage`  | Remove an override                                             |

### `GET /features` response

```json
{
  "features": {
    "beta": false,
    "beta.new-dashboard": true,
    "beta.ai-assistant": false
  }
}
```

---

## Backend usage — gating a route

Combine `@RequireFeature(key)` with your normal authorization decorator. The
`FeatureGuard` is global, so the decorator is all you add; a caller who lacks the
feature gets `403`.

```ts
import { FeatureKey } from '../feature-flags/feature-flags.constants';
import { RequireFeature } from '../feature-flags/decorators/require-feature.decorator';

@Authenticated()
@RequireFeature(FeatureKey.BETA_NEW_DASHBOARD)
@Get('dashboard/v2')
getNewDashboard() { /* only reachable when the flag is ON for this user */ }
```

Or resolve programmatically inside a service:

```ts
if (await this.featureFlags.isEnabled(user.id, FeatureKey.BETA_AI_ASSISTANT)) {
  // ...
}
```

> Feature gating is **orthogonal to RBAC**: `@RequireFeature` alone is still denied
> by the deny-by-default `PermissionsGuard` — always pair it with
> `@RequirePermissions(...)` or `@Authenticated()`.

---

## Frontend integration (React)

Fetch `GET /features` **once after login**, put the map in context, and gate UI on
it. Drop-in example:

```tsx
// features.tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type FeatureMap = Record<string, boolean>;
const FeatureContext = createContext<FeatureMap>({});

export function FeatureProvider({ token, children }: { token: string; children: ReactNode }) {
  const [features, setFeatures] = useState<FeatureMap>({});

  useEffect(() => {
    if (!token) return;
    fetch('/api/v1/features', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setFeatures(d.features ?? {}))
      .catch(() => setFeatures({})); // fail closed
  }, [token]);

  return <FeatureContext.Provider value={features}>{children}</FeatureContext.Provider>;
}

/** true only when the flag resolved ON for the current user. */
export function useFeature(key: string): boolean {
  return useContext(FeatureContext)[key] ?? false;
}

/** Conditionally render children behind a flag. */
export function Feature({ flag, children }: { flag: string; children: ReactNode }) {
  return useFeature(flag) ? <>{children}</> : null;
}
```

Usage:

```tsx
// Hide a whole module from the nav
{
  useFeature('beta.new-dashboard') && <NavLink to="/dashboard/v2">New dashboard</NavLink>;
}

// Gate a subtree
<Feature flag="beta.ai-assistant">
  <AiAssistantPanel />
</Feature>;
```

Because the backend already enforces the flag (`403` on gated routes), the
frontend map is purely for **UX** — showing/hiding — and can never be used to
bypass the server. Re-fetch `/features` after login and after any action that
could change the user's targeting.

---

## Operational recipe — open a closed beta to test users

1. The flag ships OFF globally (e.g. seeded `beta.new-dashboard`).
2. For each tester, set an override:
   ```
   PUT /api/v1/features/definitions/beta.new-dashboard/overrides
   { "userId": "<tester-uuid>", "enabled": true }
   ```
   (They also need `beta` itself ON for them — override the module too, or flip
   `beta`'s global default to ON since the module flag is just an umbrella.)
3. Ship to everyone: `PATCH /api/v1/features/definitions/beta.new-dashboard { "enabled": true }`.
4. Emergency off: same `PATCH` with `"enabled": false` — an instant kill-switch.

---

## Extending the targeting model

The evaluator resolves **global default + per-account override** today. The schema
and the pure evaluator are shaped so you can add more dimensions (per-role
segments, percentage/canary rollout via a stable hash of `userId`) without a
data migration — add a rule table and extend `resolveFlag`. See the code-review
note and the industry references (LaunchDarkly percentage rollouts, Unleash
strategies) for the standard shapes.
