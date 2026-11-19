'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Offer } from '@/types/logistics';

/**
 * Booking in progress. Kept in sessionStorage (this tab only, cleared when it
 * closes) so a visitor who must sign in or create an account half-way through
 * comes back to the same step without retyping anything.
 */
export interface BookingDraft {
  fromCountry: string;
  toCountry: string;
  weightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  description: string;
  offer: Offer | null;
}

const KEY = 'hexatrace:booking-draft';

/** No fixed country: the page fills in the visitor's own (see useVisitorCountry). */
export const EMPTY_DRAFT: BookingDraft = {
  fromCountry: '',
  toCountry: '',
  weightKg: '1',
  lengthCm: '',
  widthCm: '',
  heightCm: '',
  description: '',
  offer: null,
};

export function useBookingDraft(initial: Partial<BookingDraft>) {
  const [draft, setDraft] = useState<BookingDraft>({ ...EMPTY_DRAFT, ...initial });
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(KEY);
      // URL parameters (from the home simulator) win over an older draft.
      if (saved && Object.keys(initial).length === 0)
        // Restoring from browser storage must happen after hydration, hence in an effect.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setDraft({ ...EMPTY_DRAFT, ...JSON.parse(saved) });
    } catch {
      // Unavailable storage: the draft simply is not restored.
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restore once on mount
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(draft));
    } catch {
      // ignore
    }
  }, [draft, restored]);

  const clear = useCallback(() => {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // ignore
    }
    setDraft(EMPTY_DRAFT);
  }, []);

  return { draft, setDraft, clear, restored };
}

export const PARCEL_PRESETS = [
  { key: 'envelope', weightKg: '0.5', l: '35', w: '25', h: '3' },
  { key: 'small', weightKg: '2', l: '30', w: '20', h: '15' },
  { key: 'medium', weightKg: '5', l: '40', w: '30', h: '25' },
  { key: 'large', weightKg: '12', l: '60', w: '40', h: '40' },
] as const;

export function formatMoney(amount: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'currency',
    currency,
  }).format(amount);
}
