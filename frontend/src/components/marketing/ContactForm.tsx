'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Textarea } from '@/components/ui/form-controls';
import { FormError } from '@/components/auth/AuthCard';
import { CountrySelect } from '@/components/app/CountrySelect';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useCountries, useVisitorCountry } from '@/hooks/logistics/queries';
import { toE164 } from '@/lib/logistics/countries';
import { apiError } from '@/lib/logistics/format';
import type { ContactKind } from '@/types/logistics';

/** Public contact form: support question, business account request or parcel claim. */
export function ContactForm({ kind, id }: { kind: ContactKind; id?: string }) {
  const t = useTranslations('app.contact');
  const { find } = useCountries();
  const visitor = useVisitorCountry();
  const [f, setF] = useState({
    name: '',
    email: '',
    company: '',
    phoneCountry: '',
    phone: '',
    trackingNumber: '',
    subject: '',
    message: '',
  });
  const [reference, setReference] = useState<string | null>(null);
  // Anti-spam: robots fill the hidden field and send at once.
  const [website, setWebsite] = useState('');
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set =
    (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setF(x => ({ ...x, [k]: e.target.value }));

  if (reference) {
    return (
      <div
        id={id}
        className="ht-fade-up flex items-start gap-3 rounded-2xl border bg-success/10 p-6 text-success"
      >
        <CheckCircle2 className="h-6 w-6 shrink-0" />
        <div>
          <p className="font-semibold">{t('sentTitle')}</p>
          <p className="text-sm">{t('sentBody', { reference })}</p>
        </div>
      </div>
    );
  }

  return (
    <form
      id={id}
      className="relative grid gap-4 rounded-2xl border bg-card p-6 sm:grid-cols-2"
      onSubmit={async e => {
        e.preventDefault();
        // A business request must leave a number the team can call back.
        const phone = f.phone.trim() ? toE164(f.phone, find(f.phoneCountry || visitor)) : null;
        if ((kind === 'BUSINESS' && !phone) || (f.phone.trim() && !phone)) {
          setError(t('badPhone'));
          return;
        }
        setBusy(true);
        setError(null);
        try {
          const res = await logisticsApi.contact({
            kind,
            name: f.name.trim(),
            email: f.email.trim(),
            phone: phone ?? undefined,
            company: f.company.trim() || undefined,
            trackingNumber: f.trackingNumber.trim() || undefined,
            subject: f.subject.trim() || t(`defaultSubject.${kind}`),
            message: f.message.trim(),
            website: website || undefined,
            fillMs: Date.now() - shownAt.current,
          });
          setReference(res.reference);
        } catch (err) {
          const info = apiError(err);
          setError(info.status === 429 ? t('tooMany') : info.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label={t('name')} htmlFor={`${kind}-name`} required>
        <Input id={`${kind}-name`} value={f.name} onChange={set('name')} required />
      </Field>
      <Field label={t('email')} htmlFor={`${kind}-email`} required>
        <Input id={`${kind}-email`} type="email" value={f.email} onChange={set('email')} required />
      </Field>
      {kind === 'BUSINESS' && (
        <>
          <Field
            label={t('company')}
            htmlFor={`${kind}-company`}
            required
            className="sm:col-span-2"
          >
            <Input id={`${kind}-company`} value={f.company} onChange={set('company')} required />
          </Field>
          <Field label={t('phoneCountry')} htmlFor={`${kind}-phone-country`}>
            <CountrySelect
              id={`${kind}-phone-country`}
              value={f.phoneCountry || visitor}
              onChange={code => setF(x => ({ ...x, phoneCountry: code }))}
            />
          </Field>
          <Field label={t('phone')} htmlFor={`${kind}-phone`} required hint={t('phoneHint')}>
            <Input
              id={`${kind}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={f.phone}
              onChange={set('phone')}
              required
            />
          </Field>
        </>
      )}
      {kind === 'CLAIM' && (
        <Field
          label={t('trackingNumber')}
          htmlFor={`${kind}-tn`}
          required
          className="sm:col-span-2"
        >
          <Input
            id={`${kind}-tn`}
            className="font-code uppercase"
            value={f.trackingNumber}
            onChange={set('trackingNumber')}
            required
          />
        </Field>
      )}
      <Field label={t('subject')} htmlFor={`${kind}-subject`} className="sm:col-span-2">
        <Input
          id={`${kind}-subject`}
          value={f.subject}
          onChange={set('subject')}
          placeholder={t(`defaultSubject.${kind}`)}
        />
      </Field>
      <Field label={t('message')} htmlFor={`${kind}-message`} required className="sm:col-span-2">
        <Textarea
          id={`${kind}-message`}
          rows={5}
          value={f.message}
          onChange={set('message')}
          required
          maxLength={4000}
        />
      </Field>
      {/* Hidden from people (and from screen readers); robots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor={`${kind}-website`}>Website</label>
        <input
          id={`${kind}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={e => setWebsite(e.target.value)}
        />
      </div>
      <div className="sm:col-span-2">
        <FormError message={error} />
      </div>
      <div className="flex items-center justify-between gap-3 sm:col-span-2">
        <p className="text-xs text-muted-foreground">{t('privacy')}</p>
        <Button type="submit" disabled={busy}>
          <Send /> {t('send')}
        </Button>
      </div>
    </form>
  );
}
