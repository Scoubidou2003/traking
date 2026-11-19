import format from 'string-format';
import { getRequestLang } from '../http/context';
import enAuth from './locales/en/auth.json';
import enCommon from './locales/en/common.json';
import enEmail from './locales/en/email.json';
import enFeatureFlags from './locales/en/featureFlags.json';
import enLogistics from './locales/en/logistics.json';
import frAuth from './locales/fr/auth.json';
import frCommon from './locales/fr/common.json';
import frEmail from './locales/fr/email.json';
import frFeatureFlags from './locales/fr/featureFlags.json';
import frLogistics from './locales/fr/logistics.json';

/**
 * API translations: same files and same behaviour as the NestJS backend's
 * nestjs-i18n setup (fallback language `en`, keys `file.path.to.key`,
 * `{arg}` placeholders through string-format, the formatter nestjs-i18n uses).
 */
const TRANSLATIONS: Record<string, Record<string, unknown>> = {
  en: {
    auth: enAuth,
    common: enCommon,
    email: enEmail,
    featureFlags: enFeatureFlags,
    logistics: enLogistics,
  },
  fr: {
    auth: frAuth,
    common: frCommon,
    email: frEmail,
    featureFlags: frFeatureFlags,
    logistics: frLogistics,
  },
};

export const SUPPORTED_LANGUAGES = Object.keys(TRANSLATIONS);
export const FALLBACK_LANGUAGE = 'en';

function lookup(lang: string, key: string): unknown {
  let cur: unknown = TRANSLATIONS[lang];
  for (const part of key.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** nestjs-i18n's next fallback: strip the region (fr-CA → fr), else the fallback language. */
function nextFallback(lang: string): string {
  const sep = Math.max(lang.lastIndexOf('-'), lang.lastIndexOf('_'));
  return sep !== -1 ? lang.slice(0, sep) : FALLBACK_LANGUAGE;
}

/** Translates `key` in `lang` (with fallbacks); undefined when no language has it. */
export function translateIn(
  lang: string,
  key: string,
  args?: Record<string, unknown>
): string | undefined {
  const seen = new Set<string>();
  let current = lang;
  while (!seen.has(current)) {
    seen.add(current);
    const found = lookup(current, key);
    if (typeof found === 'string' && found) return args ? format(found, args) : found;
    if (current === FALLBACK_LANGUAGE) break;
    current = nextFallback(current);
  }
  return undefined;
}

/**
 * Same contract as the backend's `t()`: the translation in the request's
 * language, or `fallback` (English) when there is no request context or the
 * key is missing — never a raw key.
 */
export function t(key: string, fallback: string, args?: Record<string, unknown>): string {
  const lang = getRequestLang();
  if (!lang) return fallback;
  try {
    return translateIn(lang, key, args) ?? fallback;
  } catch {
    return fallback;
  }
}

// --- Language resolution (nestjs-i18n resolvers, same order) -------------------

interface ParsedLanguage {
  code: string;
  script: string | null;
  region: string | null;
  quality: number;
}

/** nestjs-i18n's accept-language parser, verbatim behaviour. */
function parseAcceptLanguage(al: string): ParsedLanguage[] {
  const result: ParsedLanguage[] = [];
  for (const raw of al.split(',')) {
    const m = raw.trim();
    if (!m) continue;
    const bits = m.split(';');
    const ietf = bits[0].split('-');
    const hasScript = ietf.length === 3;
    result.push({
      code: ietf[0],
      script: hasScript ? ietf[1] : null,
      region: hasScript ? ietf[2] : ietf[1] || null,
      quality: bits[1] ? parseFloat(bits[1].split('=')[1]) : 1.0,
    });
  }
  return result.sort((a, b) => b.quality - a.quality);
}

function pick(supported: string[], acceptLanguage: string, loose: boolean): string | null {
  const parsed = parseAcceptLanguage(acceptLanguage);
  const sup = supported.map(s => {
    const bits = s.split('-');
    const hasScript = bits.length === 3;
    return {
      code: bits[0],
      script: hasScript ? bits[1] : null,
      region: hasScript ? bits[2] : bits[1] || null,
    };
  });
  for (const lang of parsed) {
    const code = lang.code.toLowerCase();
    const region = lang.region?.toLowerCase() ?? null;
    const script = lang.script?.toLowerCase() ?? null;
    for (let j = 0; j < sup.length; j++) {
      if (
        code === sup[j].code.toLowerCase() &&
        (loose || !script || script === (sup[j].script?.toLowerCase() ?? null)) &&
        (loose || !region || region === (sup[j].region?.toLowerCase() ?? null))
      ) {
        return supported[j];
      }
    }
  }
  return null;
}

/**
 * Language of a request, resolved like the backend: `?lang=`, then
 * Accept-Language (strict, then loose match), then the `x-lang` header;
 * the fallback language when none gives a value.
 */
export function resolveRequestLanguage(url: URL, headers: Headers): string {
  const fromQuery = url.searchParams.get('lang');
  if (fromQuery) return fromQuery;
  const accept = headers.get('accept-language');
  if (accept) {
    const picked =
      pick(SUPPORTED_LANGUAGES, accept, false) ?? pick(SUPPORTED_LANGUAGES, accept, true);
    if (picked) return picked;
  }
  const fromHeader = headers.get('x-lang');
  if (fromHeader) return fromHeader;
  return FALLBACK_LANGUAGE;
}
