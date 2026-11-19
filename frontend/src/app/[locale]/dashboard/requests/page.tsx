'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ErrorState, LoadingRows, PageHeader } from '@/components/app/states';
import { DeliveryRequestList, MessageList, StatusTabs } from '@/components/app/InboxViews';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { toastService } from '@/lib/toast/toastService';
import type { RequestStatus } from '@/types/logistics';

/** Recipient requests (reschedule, hold, instructions) and claims about our parcels. */
export default function RequestsPage() {
  const t = useTranslations('app.inbox');
  const qc = useQueryClient();
  const [status, setStatus] = useState<RequestStatus>('PENDING');
  const inbox = useQuery({
    queryKey: ['inbox', status],
    queryFn: () => logisticsApi.inbox(status),
    refetchInterval: 60_000,
    meta: { silent: true },
  });
  const done = async () => {
    toastService.success(t('updated'));
    await qc.invalidateQueries({ queryKey: ['inbox'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <StatusTabs value={status} onChange={setStatus} />
      {inbox.isLoading && <LoadingRows />}
      {inbox.isError && <ErrorState error={inbox.error} onRetry={() => inbox.refetch()} />}
      {inbox.data && (
        <div className="grid gap-6 xl:grid-cols-2">
          <section>
            <h2 className="mb-3 font-semibold">
              {t('deliveryRequests', { count: inbox.data.deliveryRequests.length })}
            </h2>
            <DeliveryRequestList
              items={inbox.data.deliveryRequests}
              onHandle={(id, s) => logisticsApi.handleDeliveryRequest(id, s).then(done)}
            />
          </section>
          <section>
            <h2 className="mb-3 font-semibold">
              {t('messages', { count: inbox.data.messages.length })}
            </h2>
            <MessageList
              items={inbox.data.messages}
              onHandle={(id, s) => logisticsApi.handleMessage(id, s).then(done)}
            />
          </section>
        </div>
      )}
    </div>
  );
}
