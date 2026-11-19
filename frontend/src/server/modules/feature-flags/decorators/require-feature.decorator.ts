import { SetMetadata } from '@/server/core/nest';

export const REQUIRE_FEATURE_KEY = 'authz:feature';

/**
 * Gate a route behind a feature flag, enforced server-side by `FeatureGuard`.
 *
 * Orthogonal to authorization — combine it with `@RequirePermissions(...)` or
 * `@Authenticated()` (a route with only `@RequireFeature` is still denied by the
 * deny-by-default PermissionsGuard). When the flag is OFF for the caller the
 * route responds 403; the frontend already hides it from the `GET /features`
 * payload, so this is the backstop.
 *
 * @example
 *   @Authenticated()
 *   @RequireFeature(FeatureKey.BETA_NEW_DASHBOARD)
 *   @Get('dashboard/v2')
 *   getNewDashboard() {...}
 */
export const RequireFeature = (key: string): ReturnType<typeof SetMetadata> =>
  SetMetadata(REQUIRE_FEATURE_KEY, key);
