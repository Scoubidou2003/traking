'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Cookie } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { onConsentOpen, saveConsent, useConsent, type ConsentChoice } from '@/lib/consent';

/**
 * Cookie banner: accepting and refusing are equally easy (same size, same
 * place), nothing optional runs before a choice, and the footer link reopens it.
 */
export function CookieConsent() {
  const t = useTranslations('app.consent');
  const choice = useConsent();
  // Reopened from the footer link although a choice exists.
  const [reopened, setReopened] = useState(false);
  useEffect(() => onConsentOpen(() => setReopened(true)), []);

  if (choice !== null && !reopened) return null;

  const choose = (c: ConsentChoice) => {
    saveConsent(c);
    setReopened(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="consent-title"
      aria-describedby="consent-body"
      className="ht-fade-up fixed inset-x-3 bottom-3 z-[1200] mx-auto max-w-3xl rounded-2xl border bg-card p-4 shadow-2xl sm:inset-x-6 sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <span className="hidden rounded-xl bg-accent p-2.5 text-accent-foreground sm:block">
          <Cookie className="h-5 w-5" />
        </span>
        <div className="flex-1 text-sm">
          <p id="consent-title" className="font-semibold">
            {t('title')}
          </p>
          <p id="consent-body" className="mt-1 text-muted-foreground">
            {t('body')}{' '}
            <Link
              href="/privacy#cookies"
              className="font-medium text-brand underline-offset-2 hover:underline"
            >
              {t('more')}
            </Link>
          </p>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
          <Button variant="outline" onClick={() => choose('denied')}>
            {t('refuse')}
          </Button>
          <Button onClick={() => choose('granted')}>{t('accept')}</Button>
        </div>
      </div>
    </div>
  );
}
