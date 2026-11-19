/**
 * Well-known feature-flag keys seeded by `prisma/seed.ts`.
 *
 * Reference these in `@RequireFeature(...)` and in server code instead of raw
 * strings (the same reason the RBAC layer uses named permissions). Flags are
 * DB-backed and dynamic, so keys created at runtime through the admin API are
 * equally valid — this object just gives the seeded ones a typed, discoverable
 * home and prevents typos in code paths.
 */
export const FeatureKey = {
  /** Umbrella module flag; turning it OFF disables every `beta.*` sub-feature. */
  BETA: 'beta',
  /** Redesigned analytics dashboard (closed beta). */
  BETA_NEW_DASHBOARD: 'beta.new-dashboard',
  /** AI assistant (closed beta). */
  BETA_AI_ASSISTANT: 'beta.ai-assistant',
} as const;

export type FeatureKey = (typeof FeatureKey)[keyof typeof FeatureKey];

/** Validation pattern for a flag key: dot-namespaced lowercase segments. */
export const FEATURE_KEY_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
