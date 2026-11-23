'use client';

import { useEffect } from 'react';
import Script from 'next/script';
import { useConsent } from '@/lib/consent';

type VercelEvent = { type: 'pageview' | 'event'; url: string };

declare global {
  interface Window {
    va?: (event: string, payload?: unknown) => void;
    vaq?: unknown[][];
  }
}

/** Tracking results never reach the statistics with their parcel number. */
function scrub(event: VercelEvent): VercelEvent {
  return {
    ...event,
    url: event.url.replace(/\/track\/[^/?#]+/, '/track/[numero]').replace(/[?#].*$/, ''),
  };
}

/**
 * Anonymous audience measurement (Vercel Web Analytics: no cookie, no
 * cross-site tracking), loaded only after the visitor accepted. It needs
 * Web Analytics enabled in the Vercel project; elsewhere the script is simply
 * absent (404) and nothing is measured.
 */
export function AudienceMeasurement() {
  const granted = useConsent() === 'granted';

  useEffect(() => {
    if (!granted) return;
    // The queue Vercel's script reads when it loads (its documented HTML setup).
    window.va =
      window.va ||
      function (...args: unknown[]) {
        (window.vaq = window.vaq || []).push(args);
      };
    window.va('beforeSend', scrub);
  }, [granted]);

  if (!granted || process.env.NODE_ENV !== 'production') return null;
  return <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />;
}
