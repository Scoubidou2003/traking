'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  CalendarClock,
  CheckCircle2,
  KeyRound,
  MapPin,
  MessageSquareText,
  ShieldCheck,
} from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { Reveal } from '@/components/marketing/Motion';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Textarea } from '@/components/ui/form-controls';
import { FormError } from '@/components/auth/AuthCard';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, formatDate, formatDateTime } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';
import type { DeliveryRequestType } from '@/types/logistics';

const ACTIONS: { type: DeliveryRequestType; icon: React.ComponentType<{ className?: string }> }[] =
  [
    { type: 'RESCHEDULE', icon: CalendarClock },
    { type: 'HOLD_AT_AGENCY', icon: MapPin },
    { type: 'INSTRUCTIONS', icon: MessageSquareText },
  ];

function ReceiveContent() {
  const t = useTranslations('app.receive');
  const params = useSearchParams();
  const [number, setNumber] = useState(params.get('n') ?? '');
  const [code, setCode] = useState('');
  const [session, setSession] = useState<{ number: string; token: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const verify = async () => {
    setBusy(true);
    setError(null);
    const n = number.trim().toUpperCase().replace(/\s+/g, '');
    try {
      const { token } = await logisticsApi.verifyRecipient(n, code.trim());
      setSession({ number: n, token });
    } catch (err) {
      const info = apiError(err);
      setError(
        info.status === 404
          ? t('unknown')
          : info.status === 429
            ? t('tooMany')
            : info.status === 422
              ? t('badCode')
              : info.message
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <section className="border-b bg-gradient-to-b from-card to-background">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h1 className="ht-fade-up text-3xl font-semibold tracking-tight sm:text-4xl">
            {t('title')}
          </h1>
          <p
            className="ht-fade-up mt-2 max-w-2xl text-muted-foreground"
            style={{ animationDelay: '80ms' }}
          >
            {t('subtitle')}
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {ACTIONS.map(({ type, icon: Icon }, i) => (
              <Reveal key={type} delay={i * 80} className="rounded-2xl border bg-card p-4">
                <Icon className="mb-2 h-5 w-5 text-brand" />
                <p className="font-medium">{t(`action.${type}`)}</p>
                <p className="text-sm text-muted-foreground">{t(`actionHint.${type}`)}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-3xl px-4 py-10">
        {!session ? (
          <Reveal>
            <form
              className="space-y-4 rounded-2xl border bg-card p-6"
              onSubmit={e => {
                e.preventDefault();
                void verify();
              }}
            >
              <h2 className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-5 w-5 text-brand" /> {t('verifyTitle')}
              </h2>
              <p className="text-sm text-muted-foreground">{t('verifyHint')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('trackingNumber')} htmlFor="n" required>
                  <Input
                    id="n"
                    className="font-code uppercase"
                    value={number}
                    onChange={e => setNumber(e.target.value)}
                  />
                </Field>
                <Field label={t('code')} htmlFor="c" required hint={t('codeHint')}>
                  <Input
                    id="c"
                    value={code}
                    onChange={e => setCode(e.target.value)}
                    autoComplete="off"
                  />
                </Field>
              </div>
              <FormError message={error} />
              <Button type="submit" size="lg" disabled={busy || !number.trim() || !code.trim()}>
                <KeyRound /> {t('verify')}
              </Button>
            </form>
          </Reveal>
        ) : (
          <ManagePanel
            number={session.number}
            token={session.token}
            onExpired={() => setSession(null)}
          />
        )}
      </div>
    </PublicLayout>
  );
}

function ManagePanel({
  number,
  token,
  onExpired,
}: {
  number: string;
  token: string;
  onExpired: () => void;
}) {
  const t = useTranslations('app.receive');
  const locale = useLocale();
  const qc = useQueryClient();
  const options = useQuery({
    queryKey: ['recipient', number],
    queryFn: () => logisticsApi.recipientOptions(number, token),
    meta: { silent: true },
  });
  const [type, setType] = useState<DeliveryRequestType>('RESCHEDULE');
  const [date, setDate] = useState('');
  const [agencyId, setAgencyId] = useState('');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // Allowed window for a new delivery day: tomorrow … +30 days (checked again by the API).
  const [[tomorrow, max]] = useState(() => [
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
    new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
  ]);
  const expired = options.isError && apiError(options.error).status === 401;
  useEffect(() => {
    if (expired) onExpired();
  }, [expired, onExpired]);

  if (options.isLoading) return <div className="h-60 animate-pulse rounded-2xl bg-muted" />;
  if (options.isError || !options.data) {
    return <FormError message={apiError(options.error).message} />;
  }
  const o = options.data;
  const ready =
    (type === 'RESCHEDULE' && date) ||
    (type === 'HOLD_AT_AGENCY' && agencyId) ||
    (type === 'INSTRUCTIONS' && instructions.trim());

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await logisticsApi.recipientRequest(number, {
        token,
        type,
        requestedDate: type === 'RESCHEDULE' ? date : undefined,
        agencyId: type === 'HOLD_AT_AGENCY' ? agencyId : undefined,
        instructions: instructions.trim() || undefined,
      });
      setSent(true);
      setInstructions('');
      await qc.invalidateQueries({ queryKey: ['recipient', number] });
    } catch (err) {
      const info = apiError(err);
      if (info.status === 401) onExpired();
      setError(info.code === 'REQUEST_TOO_LATE' ? t('tooLate') : info.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Reveal className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5">
        <div>
          <p className="font-code text-lg font-semibold">{o.trackingNumber}</p>
          <p className="text-sm text-muted-foreground">
            {t('for', { name: o.recipient.name, city: o.recipient.city })}
          </p>
        </div>
        <ShipmentStatusBadge status={o.status} />
      </Reveal>

      {o.closed || o.status === 'OUT_FOR_DELIVERY' ? (
        <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
          {t('tooLate')}
        </p>
      ) : (
        <Reveal className="space-y-5 rounded-2xl border bg-card p-6">
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
            {ACTIONS.map(({ type: ty, icon: Icon }) => (
              <button
                key={ty}
                type="button"
                role="radio"
                aria-checked={type === ty}
                onClick={() => {
                  setType(ty);
                  setSent(false);
                }}
                className={cn(
                  'ht-lift flex items-center gap-2 rounded-xl border p-3 text-left text-sm font-medium',
                  type === ty ? 'border-brand bg-accent' : 'bg-background'
                )}
              >
                <Icon className="h-4 w-4 text-brand" /> {t(`action.${ty}`)}
              </button>
            ))}
          </div>
          {type === 'RESCHEDULE' && (
            <Field label={t('newDate')} htmlFor="d" hint={t('newDateHint')}>
              <Input
                id="d"
                type="date"
                min={tomorrow}
                max={max}
                value={date}
                onChange={e => setDate(e.target.value)}
                className="max-w-xs"
              />
            </Field>
          )}
          {type === 'HOLD_AT_AGENCY' && (
            <div className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
              {o.agencies.map(a => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAgencyId(a.id)}
                  className={cn(
                    'rounded-xl border p-3 text-left text-sm',
                    agencyId === a.id ? 'border-brand bg-accent' : 'bg-background'
                  )}
                >
                  <span className="block font-medium">{a.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {[a.addressLine1, a.postalCode, a.city].filter(Boolean).join(', ')}
                  </span>
                </button>
              ))}
            </div>
          )}
          <Field
            label={type === 'INSTRUCTIONS' ? t('instructions') : t('note')}
            htmlFor="i"
            hint={type === 'INSTRUCTIONS' ? t('instructionsHint') : undefined}
          >
            <Textarea
              id="i"
              value={instructions}
              onChange={e => setInstructions(e.target.value)}
              maxLength={500}
            />
          </Field>
          <FormError message={error} />
          {sent && (
            <p className="ht-fade-up flex items-center gap-2 rounded-xl bg-success/10 p-3 text-sm text-success">
              <CheckCircle2 className="h-4 w-4" /> {t('sent')}
            </p>
          )}
          <Button size="lg" disabled={!ready || busy} onClick={() => void submit()}>
            {t('send')}
          </Button>
        </Reveal>
      )}

      {o.requests.length > 0 && (
        <Reveal className="rounded-2xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">{t('myRequests')}</h2>
          <ul className="divide-y text-sm">
            {o.requests.map(r => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {t(`action.${r.type}`)}
                  {r.requestedDate && ` · ${formatDate(r.requestedDate, locale, 'UTC')}`}
                  {r.agency && ` · ${r.agency.name}`}
                  <span className="block text-xs text-muted-foreground">
                    {formatDateTime(r.createdAt, locale)}
                  </span>
                </span>
                <Badge
                  tone={
                    r.status === 'HANDLED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'info'
                  }
                >
                  {t(`status.${r.status}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </Reveal>
      )}
      <p className="text-xs text-muted-foreground">{t('handledBy')}</p>
    </div>
  );
}

export default function ReceivePage() {
  return (
    <Suspense>
      <ReceiveContent />
    </Suspense>
  );
}
