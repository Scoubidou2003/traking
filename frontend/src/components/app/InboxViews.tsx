'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Check, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatDateTime } from '@/lib/logistics/format';
import type { ContactMessage, Inbox, RequestStatus } from '@/types/logistics';

export function StatusTabs({
  value,
  onChange,
}: {
  value: RequestStatus;
  onChange: (s: RequestStatus) => void;
}) {
  const t = useTranslations('app.inbox');
  return (
    <div className="mb-4 inline-flex rounded-lg border bg-card p-1" role="tablist">
      {(['PENDING', 'HANDLED', 'REJECTED'] as const).map(s => (
        <button
          key={s}
          role="tab"
          aria-selected={value === s}
          onClick={() => onChange(s)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${value === s ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'}`}
        >
          {t(`status.${s}`)}
        </button>
      ))}
    </div>
  );
}

function Actions({
  pending,
  onHandle,
}: {
  pending: boolean;
  onHandle: (s: RequestStatus) => void;
}) {
  const t = useTranslations('app.inbox');
  if (!pending) return null;
  return (
    <div className="flex gap-2">
      <Button size="sm" onClick={() => onHandle('HANDLED')}>
        <Check /> {t('markHandled')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => onHandle('REJECTED')}>
        <X /> {t('reject')}
      </Button>
    </div>
  );
}

export function DeliveryRequestList({
  items,
  onHandle,
}: {
  items: Inbox['deliveryRequests'];
  onHandle: (id: string, s: RequestStatus) => void;
}) {
  const t = useTranslations('app.inbox');
  const locale = useLocale();
  if (items.length === 0)
    return (
      <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">{t('none')}</p>
    );
  return (
    <ul className="space-y-3">
      {items.map(r => (
        <li
          key={r.id}
          className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-card p-4"
        >
          <div className="min-w-0 space-y-1 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              <Badge tone="info">{t(`type.${r.type}`)}</Badge>
              <Link
                href={`/dashboard/shipments/${r.shipment.id}`}
                className="font-code hover:underline"
              >
                {r.shipment.trackingNumber}
              </Link>
            </p>
            {r.requestedDate && (
              <p>{t('wishedDate', { date: formatDate(r.requestedDate, locale, 'UTC') })}</p>
            )}
            {r.agency && <p>{t('agency', { name: r.agency.name, city: r.agency.city })}</p>}
            {r.instructions && <p className="italic">« {r.instructions} »</p>}
            <p className="text-xs text-muted-foreground">{formatDateTime(r.createdAt, locale)}</p>
          </div>
          <Actions pending={r.status === 'PENDING'} onHandle={s => onHandle(r.id, s)} />
        </li>
      ))}
    </ul>
  );
}

export function MessageList({
  items,
  onHandle,
  linkShipments = true,
  renderExtra,
}: {
  items: ContactMessage[];
  onHandle: (id: string, s: RequestStatus) => void;
  linkShipments?: boolean;
  /** Extra block under a message (platform console: requester's account, approval). */
  renderExtra?: (m: ContactMessage) => React.ReactNode;
}) {
  const t = useTranslations('app.inbox');
  const locale = useLocale();
  if (items.length === 0)
    return (
      <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">{t('none')}</p>
    );
  return (
    <ul className="space-y-3">
      {items.map(m => (
        <li key={m.id} className="rounded-lg border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                <Badge
                  tone={
                    m.kind === 'CLAIM' ? 'warning' : m.kind === 'BUSINESS' ? 'progress' : 'neutral'
                  }
                >
                  {t(`kind.${m.kind}`)}
                </Badge>
                {m.subject}
              </p>
              <p className="text-muted-foreground">
                {m.name} ·{' '}
                <a href={`mailto:${m.email}`} className="text-brand hover:underline">
                  {m.email}
                </a>
                {m.phone && (
                  <>
                    {' · '}
                    <a href={`tel:${m.phone}`} className="text-brand hover:underline">
                      {m.phone}
                    </a>
                  </>
                )}
                {m.company && ` · ${m.company}`}
                {m.trackingNumber && !linkShipments && ` · ${m.trackingNumber}`}
              </p>
              {m.trackingNumber && linkShipments && (
                <Link
                  href={`/dashboard/shipments?search=${m.trackingNumber}`}
                  className="font-code text-xs text-brand hover:underline"
                >
                  {m.trackingNumber}
                </Link>
              )}
            </div>
            <Actions pending={m.status === 'PENDING'} onHandle={s => onHandle(m.id, s)} />
          </div>
          <p className="mt-3 whitespace-pre-line rounded-md bg-muted/50 p-3">{m.message}</p>
          {renderExtra?.(m)}
          <p className="mt-2 text-xs text-muted-foreground">
            {formatDateTime(m.createdAt, locale)} ·{' '}
            {t('reference', { ref: m.id.slice(0, 8).toUpperCase() })}
          </p>
        </li>
      ))}
    </ul>
  );
}
