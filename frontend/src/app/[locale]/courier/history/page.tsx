'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { EmptyState, ErrorState, LoadingRows } from '@/components/app/states';
import { useHistory } from '@/hooks/logistics/queries';
import { formatDateTime } from '@/lib/logistics/format';

export default function CourierHistoryPage() {
  const t = useTranslations('app.courier');
  const to = useTranslations('app.outcome');
  const locale = useLocale();
  const history = useHistory();
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">{t('historyTitle')}</h1>
      <p className="text-sm text-muted-foreground">{t('historyHint')}</p>
      {history.isLoading && <LoadingRows rows={4} />}
      {history.isError && <ErrorState error={history.error} onRetry={() => history.refetch()} />}
      {history.data?.length === 0 && (
        <EmptyState className="rounded-xl border bg-card" title={t('noHistory')} />
      )}
      <ul className="space-y-2">
        {history.data?.map(h => (
          <li key={h.id} className="rounded-xl border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{h.shipment.recipient.name}</p>
              <Badge tone={h.outcome === 'DELIVERED' ? 'success' : 'warning'}>
                {to(h.outcome)}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {h.shipment.recipient.city} · {formatDateTime(h.occurredAt, locale)}
            </p>
            <p className="font-code text-xs text-muted-foreground">{h.shipment.trackingNumber}</p>
            {h.reason && <p className="mt-1 text-sm">{h.reason}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
