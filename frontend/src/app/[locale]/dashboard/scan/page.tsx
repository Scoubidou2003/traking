'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { PageHeader } from '@/components/app/states';
import { QrScanner } from '@/components/scan/QrScanner';
import { ScanFeedback, type ScanOutcome } from '@/components/scan/ScanFeedback';
import { useAgencies } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, newIdempotencyKey } from '@/lib/logistics/format';
import type { ScanContext } from '@/types/logistics';

const CONTEXTS: ScanContext[] = ['IDENTIFY', 'PICKUP', 'HUB_ARRIVAL', 'HUB_DEPARTURE', 'RETURN'];

/** Hub / counter scanning by staff (couriers use their own app). */
export default function StaffScanPage() {
  const t = useTranslations('app.scan');
  const qc = useQueryClient();
  const agencies = useAgencies();
  const [context, setContext] = useState<ScanContext>('HUB_ARRIVAL');
  const [agencyId, setAgencyId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [log, setLog] = useState<ScanOutcome[]>([]);

  const scan = async (code: string) => {
    setBusy(true);
    let result: ScanOutcome;
    try {
      const response = await logisticsApi.scan({
        code,
        context,
        idempotencyKey: newIdempotencyKey(),
        agencyId: context === 'HUB_ARRIVAL' ? agencyId || undefined : undefined,
        reason: context === 'RETURN' ? reason.trim() || undefined : undefined,
      });
      result = { kind: 'ok', response };
      qc.invalidateQueries({ queryKey: ['shipments'] });
    } catch (err) {
      result = { kind: 'error', error: apiError(err), code };
    } finally {
      setBusy(false);
    }
    setOutcome(result);
    setLog(l => [result, ...l].slice(0, 20));
  };

  const blocked =
    (context === 'HUB_ARRIVAL' && !agencyId) || (context === 'RETURN' && !reason.trim());

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('staffTitle')} description={t('staffSubtitle')} />
      <div className="space-y-4">
        <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
          <Field label={t('context')} htmlFor="context">
            <Select
              id="context"
              value={context}
              onChange={e => setContext(e.target.value as ScanContext)}
            >
              {CONTEXTS.map(c => (
                <option key={c} value={c}>
                  {t(`contexts.${c}`)}
                </option>
              ))}
            </Select>
          </Field>
          {context === 'HUB_ARRIVAL' && (
            <Field label={t('agency')} htmlFor="agency" required>
              <Select id="agency" value={agencyId} onChange={e => setAgencyId(e.target.value)}>
                <option value="">{t('chooseAgency')}</option>
                {agencies.data?.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {context === 'RETURN' && (
            <Field label={t('returnReason')} htmlFor="reason" required className="sm:col-span-2">
              <Textarea
                id="reason"
                rows={2}
                value={reason}
                onChange={e => setReason(e.target.value)}
              />
            </Field>
          )}
        </div>
        {blocked ? (
          <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
            {t('completeContext')}
          </p>
        ) : (
          <QrScanner onCode={scan} busy={busy} />
        )}
        <ScanFeedback outcome={outcome} />
        {log.length > 1 && (
          <div className="rounded-lg border bg-card">
            <p className="border-b px-4 py-2 text-sm font-medium">{t('session')}</p>
            <ul className="divide-y text-sm">
              {log.slice(1).map((o, i) => (
                <li key={i} className="flex justify-between gap-2 px-4 py-2">
                  {o.kind === 'ok' ? (
                    <Link
                      href={`/dashboard/shipments/${o.response.shipment.id}`}
                      className="font-code hover:underline"
                    >
                      {o.response.shipment.trackingNumber}
                    </Link>
                  ) : (
                    <span className="font-code truncate">{o.code}</span>
                  )}
                  <span className="text-muted-foreground">
                    {o.kind === 'ok'
                      ? t(`results.${o.response.result}`)
                      : (o.kind === 'error' && (o.error.code ?? o.error.status)) || ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
