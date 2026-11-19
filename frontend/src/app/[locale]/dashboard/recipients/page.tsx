'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
  Pagination,
} from '@/components/app/states';
import { DirectoryTabs } from '@/components/app/DirectoryTabs';
import { useInvalidatingMutation, useRecipients } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { toastService } from '@/lib/toast/toastService';

export default function RecipientsPage() {
  const t = useTranslations('app.recipients');
  const tc = useTranslations('app.common');
  const { user } = useAuthStore();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const recipients = useRecipients(search, page);
  const anonymize = useInvalidatingMutation(
    (id: string) => logisticsApi.anonymizeRecipient(id),
    [['recipients']]
  );

  return (
    <div>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <DirectoryTabs />
      <div className="rounded-lg border bg-card">
        <div className="border-b p-3">
          <Input
            type="search"
            placeholder={t('searchPlaceholder')}
            aria-label={tc('search')}
            className="max-w-sm"
            value={search}
            onChange={e => (setSearch(e.target.value), setPage(1))}
          />
        </div>
        {recipients.isLoading && <LoadingRows />}
        {recipients.isError && (
          <ErrorState error={recipients.error} onRetry={() => recipients.refetch()} />
        )}
        {recipients.data?.data.length === 0 && (
          <EmptyState title={t('empty')} description={t('emptyHint')} />
        )}
        {recipients.data && recipients.data.data.length > 0 && (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t('name')}</TH>
                  <TH className="hidden md:table-cell">{t('address')}</TH>
                  <TH className="hidden sm:table-cell">{t('phone')}</TH>
                  <TH>{t('shipments')}</TH>
                  {can(user, Perm.ORG_MANAGE) && <TH />}
                </tr>
              </THead>
              <TBody>
                {recipients.data.data.map(r => (
                  <TR key={r.id}>
                    <TD className="font-medium">{r.name}</TD>
                    <TD className="hidden text-sm text-muted-foreground md:table-cell">
                      {r.addressLine1}, {[r.postalCode, r.city].filter(Boolean).join(' ')} ·{' '}
                      {r.countryCode}
                    </TD>
                    <TD className="hidden sm:table-cell">{r.phone ?? '—'}</TD>
                    <TD className="tabular-nums">{r._count?.shipments ?? 0}</TD>
                    {can(user, Perm.ORG_MANAGE) && (
                      <TD className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={anonymize.isPending}
                          onClick={() => {
                            if (window.confirm(t('anonymizeConfirm', { name: r.name }))) {
                              anonymize.mutate(r.id, {
                                onSuccess: () => toastService.success(t('anonymized')),
                              });
                            }
                          }}
                        >
                          <UserX /> {t('anonymize')}
                        </Button>
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={page}
              limit={recipients.data.limit}
              total={recipients.data.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t('privacyNote')}</p>
    </div>
  );
}
