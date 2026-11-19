import { I18nContext } from 'nestjs-i18n';

/**
 * Resolve a translation for the CURRENT request locale.
 *
 * `I18nContext.current()` is populated per-request by nestjs-i18n (from the
 * `?lang` query, `Accept-Language`, or `x-lang` header). When there is no
 * request context — background jobs, cron, or unit tests — we fall back to the
 * supplied English default. This keeps services locale-aware in production
 * without forcing every caller (or test) to construct an i18n context.
 *
 * @param key      dotted i18n key, e.g. `auth.login.accountDisabled`
 * @param fallback English text used when no request context is available
 * @param args     interpolation values for `{placeholders}` in the message
 */
export function t(key: string, fallback: string, args?: Record<string, unknown>): string {
  const ctx = I18nContext.current();
  if (!ctx) return fallback;
  try {
    const translated = ctx.t(key, { args }) as unknown;
    // nestjs-i18n echoes the key back when it is missing — prefer the English
    // fallback in that case so we never surface a raw key to the user.
    return typeof translated === 'string' && translated !== key ? translated : fallback;
  } catch {
    return fallback;
  }
}
