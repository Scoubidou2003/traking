import { SetMetadata } from '@/server/core/nest';

export const STEP_UP_KEY = 'authz:step-up';

/** Cookie carrying the short-lived step-up re-auth token. */
export const STEP_UP_COOKIE = 'stepup';

/**
 * Marks a route as requiring a recent step-up re-authentication (see
 * StepUpGuard). The caller must have obtained a fresh step-up token via
 * `POST /auth/step-up` within the configured TTL. Use on the most sensitive
 * operations — feature-flag / tenant mutations, privileged account creation,
 * disabling MFA.
 */
export const StepUp = (): ReturnType<typeof SetMetadata> => SetMetadata(STEP_UP_KEY, true);
