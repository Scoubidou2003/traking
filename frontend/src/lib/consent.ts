import { useSyncExternalStore } from 'react';

/**
 * The visitor's choice about audience measurement. The site sets no
 * advertising or tracking cookie: the only optional thing is the anonymous
 * audience measurement, which starts only once accepted.
 *
 * Stored in this browser only (localStorage); asked again after 6 months, as
 * the CNIL recommends.
 */
export type ConsentChoice = 'granted' | 'denied';

const KEY = 'ht-consent';
const EVENT = 'ht-consent-change';
const OPEN_EVENT = 'ht-consent-open';
const MAX_AGE_MS = 182 * 24 * 3600 * 1000;

export function readConsent(): ConsentChoice | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { choice, at } = JSON.parse(raw) as { choice: ConsentChoice; at: number };
    if (choice !== 'granted' && choice !== 'denied') return null;
    if (Date.now() - at > MAX_AGE_MS) return null;
    return choice;
  } catch {
    return null;
  }
}

export function saveConsent(choice: ConsentChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ choice, at: Date.now() }));
  } catch {
    // Private mode: the choice holds for this page only.
  }
  window.dispatchEvent(new CustomEvent<ConsentChoice>(EVENT, { detail: choice }));
}

/** Shows the banner again (footer link "Cookies"). */
export function openConsent(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onConsentOpen(fn: () => void): () => void {
  window.addEventListener(OPEN_EVENT, fn);
  return () => window.removeEventListener(OPEN_EVENT, fn);
}

/** For useSyncExternalStore: re-read the choice when it changes (here or in another tab). */
export function subscribeConsent(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** Server render: the choice is unknown, so neither the banner nor the measurement shows. */
export const CONSENT_UNKNOWN = 'unknown' as const;

export function useConsent(): ConsentChoice | null | typeof CONSENT_UNKNOWN {
  return useSyncExternalStore(subscribeConsent, readConsent, () => CONSENT_UNKNOWN);
}
