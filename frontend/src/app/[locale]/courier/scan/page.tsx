'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { QrScanner } from '@/components/scan/QrScanner';
import { ScanFeedback, type ScanOutcome } from '@/components/scan/ScanFeedback';
import { useCourierApp } from '@/providers/CourierProvider';
import { useAuthStore } from '@/stores/auth.store';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { scanQueue } from '@/lib/courier/offlineQueue';
import { apiError, newIdempotencyKey } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';
import type { ScanContext } from '@/types/logistics';

const CONTEXTS: ScanContext[] = ['LOAD', 'DELIVERY', 'PICKUP', 'IDENTIFY'];
/** Safe to replay later: the API deduplicates them by idempotency key. */
const QUEUEABLE: ScanContext[] = ['LOAD', 'PICKUP'];

function ScanContent() {
  const t = useTranslations('app.scan');
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const { online, queued, flushQueue } = useCourierApp();
  const initial = (params.get('context') as ScanContext) ?? 'LOAD';
  const [context, setContext] = useState<ScanContext>(
    CONTEXTS.includes(initial) ? initial : 'LOAD'
  );
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);

  const scan = async (code: string) => {
    const item = {
      code,
      context,
      idempotencyKey: newIdempotencyKey(),
      occurredAt: new Date().toISOString(),
    };
    const queue = () => {
      if (!user) return;
      scanQueue.add(user.id, { ...item, id: item.idempotencyKey, attempts: 0 });
      setOutcome({ kind: 'queued', code });
    };
    if (!online && QUEUEABLE.includes(context)) return queue();

    setBusy(true);
    try {
      const response = await logisticsApi.scan(item);
      setOutcome({ kind: 'ok', response });
      void qc.invalidateQueries({ queryKey: ['courier'] });
      if (response.result === 'PROOF_REQUIRED') {
        router.push(`/courier/delivery-proof?shipment=${response.shipment.id}`);
      }
    } catch (err) {
      const info = apiError(err);
      if (info.isNetwork && QUEUEABLE.includes(context)) queue();
      else setOutcome({ kind: 'error', error: info, code });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t('courierTitle')}</h1>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('context')}>
        {CONTEXTS.map(c => (
          <button
            key={c}
            role="radio"
            aria-checked={context === c}
            onClick={() => setContext(c)}
            className={cn(
              'min-h-12 rounded-lg border px-3 text-sm font-medium',
              context === c ? 'border-brand bg-accent text-accent-foreground' : 'bg-card'
            )}
          >
            {t(`contexts.${c}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t(`contextHelp.${context}`)}</p>
      <QrScanner onCode={scan} busy={busy} />
      <ScanFeedback outcome={outcome} />
      {queued.length > 0 && (
        <div className="rounded-xl border bg-card p-3 text-sm">
          <p className="font-medium">{t('queueTitle', { count: queued.length })}</p>
          <p className="text-muted-foreground">{online ? t('queueSyncing') : t('queueOffline')}</p>
          {online && (
            <button className="mt-2 text-brand" onClick={() => void flushQueue()}>
              {t('syncNow')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function CourierScanPage() {
  return (
    <Suspense>
      <ScanContent />
    </Suspense>
  );
}
