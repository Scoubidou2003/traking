'use client';

import { useLocale, useTranslations } from 'next-intl';
import { EyeOff } from 'lucide-react';
import { formatDateTime } from '@/lib/logistics/format';
import type { ShipmentEvent } from '@/types/logistics';

/**
 * Full internal history: every event, including non-public ones (assignments,
 * edits, corrections). `occurredAt` is shown; `recordedAt` is added when the
 * event was synchronised late (offline scan) so the gap is visible.
 */
export function ShipmentTimeline({
  events,
  timeZone,
}: {
  events: ShipmentEvent[];
  timeZone?: string;
}) {
  const t = useTranslations('app.shipmentDetail');
  const ts = useTranslations('app.status');
  const te = useTranslations('app.eventType');
  const locale = useLocale();
  const ordered = [...events].reverse();
  return (
    <ol className="relative space-y-4 border-l pl-6">
      {ordered.map((e, i) => {
        const late =
          new Date(e.recordedAt).getTime() - new Date(e.occurredAt).getTime() > 5 * 60_000;
        return (
          <li key={e.id} className="relative">
            <span
              aria-hidden="true"
              className={
                i === 0
                  ? 'absolute -left-[1.95rem] top-1 h-3.5 w-3.5 rounded-full border-2 border-card bg-brand'
                  : e.type === 'CORRECTION'
                    ? 'absolute -left-[1.85rem] top-1.5 h-2.5 w-2.5 rounded-full bg-warning'
                    : 'absolute -left-[1.85rem] top-1.5 h-2.5 w-2.5 rounded-full bg-border'
              }
            />
            <div className="flex flex-wrap items-center gap-x-2">
              <p className="font-medium">
                {e.type === 'STATUS_CHANGE' && e.toStatus ? ts(e.toStatus) : te(e.type)}
                {e.type === 'CORRECTION' && e.toStatus && ` → ${ts(e.toStatus)}`}
              </p>
              {!e.isPublic && (
                <span
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                  title={t('internalOnly')}
                >
                  <EyeOff className="h-3 w-3" /> {t('internal')}
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {formatDateTime(e.occurredAt, locale, timeZone)}
              {e.city && ` · ${e.city}`}
              {e.actorName && ` · ${e.actorName}`}
              {` · ${te(`source.${e.source}`)}`}
            </p>
            {late && (
              <p className="text-xs text-muted-foreground">
                {t('recordedLate', { date: formatDateTime(e.recordedAt, locale, timeZone) })}
              </p>
            )}
            {e.reason && <p className="mt-1 text-sm">{e.reason}</p>}
            {e.type === 'INFO_UPDATED' && Array.isArray(e.metadata?.fields) && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t('fieldsChanged', { fields: (e.metadata.fields as string[]).join(', ') })}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
