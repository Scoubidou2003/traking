import { env } from 'next-runtime-env';
import { z } from 'zod';

/**
 * Runtime environment configuration.
 *
 * `NEXT_PUBLIC_*` values are read through `next-runtime-env` instead of
 * `process.env`, so they are resolved when the app *runs* rather than inlined
 * when it is built. On the server they come from `process.env`; in the browser
 * they come from `window.__ENV`, injected by `<PublicEnvScript />` in the root
 * layout. One image can therefore be promoted from staging to production
 * without a rebuild.
 *
 * `NODE_ENV` stays on `process.env` on purpose — it is a build-time constant
 * inlined by the bundler, not a per-deployment value.
 */

export const isDevelopment = process.env.NODE_ENV === 'development';
export const isProduction = process.env.NODE_ENV === 'production';
export const isTest = process.env.NODE_ENV === 'test';

/** The API is served by this same Next.js app (route handlers under /api/v1). */
const SAME_ORIGIN_API_URL = '/api/v1';

const apiUrl = z
  .string()
  .refine(v => v.startsWith('/') || z.string().url().safeParse(v).success, {
    message: 'must be a path on this site (/api/v1) or an absolute URL',
  });

/**
 * Public (browser-readable) variables. Every key must be prefixed with
 * `NEXT_PUBLIC_` — `next-runtime-env` refuses to expose anything else to the
 * client. Add server-only variables to a separate schema read via `process.env`.
 */
const publicEnvSchema = z.object({
  // Same origin by default: the API is part of this app. An absolute URL is
  // still accepted (e.g. an API hosted elsewhere).
  NEXT_PUBLIC_API_URL: apiUrl.default(SAME_ORIGIN_API_URL),
  // Map tiles (public, keyless URL template). Defaults to OpenStreetMap, whose
  // public servers are for light use only — set your provider in production.
  NEXT_PUBLIC_MAP_TILE_URL: z.string().default('https://tile.openstreetmap.org/{z}/{x}/{y}.png'),
  NEXT_PUBLIC_MAP_ATTRIBUTION: z
    .string()
    .default('&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'),
  // Home page figures: starting values; the live counts from the API are
  // added on top, so each new carrier, point or country raises them by one.
  NEXT_PUBLIC_FIGURES_BASE_CARRIERS: z.coerce.number().int().min(0).default(3000),
  NEXT_PUBLIC_FIGURES_BASE_POINTS: z.coerce.number().int().min(0).default(40000),
  NEXT_PUBLIC_FIGURES_BASE_COUNTRIES: z.coerce.number().int().min(0).default(150),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/**
 * Treat blank values (`NEXT_PUBLIC_API_URL=` in a `.env` file) as absent so the
 * schema defaults apply instead of failing validation.
 */
function read(key: string): string | undefined {
  const value = env(key);
  return value === undefined || value.trim() === '' ? undefined : value;
}

let cached: PublicEnv | null = null;

/**
 * Reads and validates the public runtime environment.
 *
 * Call this from inside a render, request handler or event handler — never at
 * module scope. `env()` opts the current render out of Next's cache, which is
 * only valid within a request context.
 *
 * @throws if a required variable is missing or malformed.
 */
export function getPublicEnv(): PublicEnv {
  if (cached) return cached;

  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_API_URL: read('NEXT_PUBLIC_API_URL'),
    NEXT_PUBLIC_MAP_TILE_URL: read('NEXT_PUBLIC_MAP_TILE_URL'),
    NEXT_PUBLIC_MAP_ATTRIBUTION: read('NEXT_PUBLIC_MAP_ATTRIBUTION'),
    NEXT_PUBLIC_FIGURES_BASE_CARRIERS: read('NEXT_PUBLIC_FIGURES_BASE_CARRIERS'),
    NEXT_PUBLIC_FIGURES_BASE_POINTS: read('NEXT_PUBLIC_FIGURES_BASE_POINTS'),
    NEXT_PUBLIC_FIGURES_BASE_COUNTRIES: read('NEXT_PUBLIC_FIGURES_BASE_COUNTRIES'),
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map(issue => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Invalid runtime environment configuration:\n${issues}\n\n` +
        'Set the missing variables in your .env file (see .env.example) or in the ' +
        'container environment, then restart the app.'
    );
  }

  cached = parsed.data;
  return cached;
}

/** Base URL of the backend API, resolved at runtime. */
export function getApiBaseUrl(): string {
  return getPublicEnv().NEXT_PUBLIC_API_URL;
}

/** Starting values of the home page figures (live counts are added on top). */
export function getFiguresBase(): { carriers: number; points: number; countries: number } {
  const env = getPublicEnv();
  return {
    carriers: env.NEXT_PUBLIC_FIGURES_BASE_CARRIERS,
    points: env.NEXT_PUBLIC_FIGURES_BASE_POINTS,
    countries: env.NEXT_PUBLIC_FIGURES_BASE_COUNTRIES,
  };
}

export function getMapTileConfig(): { url: string; attribution: string } {
  const env = getPublicEnv();
  return { url: env.NEXT_PUBLIC_MAP_TILE_URL, attribution: env.NEXT_PUBLIC_MAP_ATTRIBUTION };
}
