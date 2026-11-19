'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Select } from '@/components/ui/form-controls';
import { ErrorState, LoadingRows, PageHeader } from '@/components/app/states';
import { MessageList, StatusTabs } from '@/components/app/InboxViews';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { toastService } from '@/lib/toast/toastService';
import { ApproveBusinessRequestDialog } from '@/components/platform/OrganizationDialogs';
import { RequesterAccountPanel } from '@/components/platform/RequesterAccountPanel';
import type { ContactKind, ContactMessage, RequestStatus } from '@/types/logistics';

/**
 * Business account requests (leads) and support questions not tied to a carrier.
 * A business request shows the requester's existing account and can be approved
 * in one step: the company is created and the requester becomes its owner.
 */
export default function PlatformRequestsPage() {
  const t = useTranslations('app.inbox');
  const qc = useQueryClient();
  const [status, setStatus] = useState<RequestStatus>('PENDING');
  const [kind, setKind] = useState<ContactKind | ''>('');
  const [approving, setApproving] = useState<ContactMessage | null>(null);
  const inbox = useQuery({
    queryKey: ['platform', 'inbox', status, kind],
    queryFn: () => logisticsApi.platformInbox(status, kind || undefined),
    meta: { silent: true },
  });
  return (
    <div className="space-y-4">
      <PageHeader title={t('platformTitle')} description={t('platformSubtitle')} />
      <div className="flex flex-wrap items-start gap-3">
        <StatusTabs value={status} onChange={setStatus} />
        <Select
          aria-label={t('kindFilter')}
          className="w-52"
          value={kind}
          onChange={e => setKind(e.target.value as ContactKind | '')}
        >
          <option value="">{t('allKinds')}</option>
          {(['BUSINESS', 'SUPPORT', 'CLAIM'] as const).map(k => (
            <option key={k} value={k}>
              {t(`kind.${k}`)}
            </option>
          ))}
        </Select>
      </div>
      {inbox.isLoading && <LoadingRows />}
      {inbox.isError && <ErrorState error={inbox.error} onRetry={() => inbox.refetch()} />}
      {inbox.data && (
        <MessageList
          items={inbox.data}
          linkShipments={false}
          onHandle={(id, s) =>
            logisticsApi.handlePlatformMessage(id, s).then(async () => {
              toastService.success(t('updated'));
              await qc.invalidateQueries({ queryKey: ['platform', 'inbox'] });
            })
          }
          renderExtra={m =>
            m.kind === 'BUSINESS' && (
              <RequesterAccountPanel request={m} onApprove={() => setApproving(m)} />
            )
          }
        />
      )}
      {approving && (
        <ApproveBusinessRequestDialog request={approving} onClose={() => setApproving(null)} />
      )}
    </div>
  );
}
