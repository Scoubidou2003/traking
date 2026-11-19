'use client';

import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ErrorState, LoadingRows, PageHeader, Pagination } from '@/components/app/states';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { formatDateTime } from '@/lib/logistics/format';

/** Audit trail. The API scopes it to the caller's organization (all tenants for the platform). */
export function AuditLogView({ showTenant = false }: { showTenant?: boolean }) {
  const t = useTranslations('app.audit');
  const locale = useLocale();
  const [page, setPage] = useState(1);
  const audit = useQuery({
    queryKey: ['audit', page],
    queryFn: () => logisticsApi.audit(page),
    placeholderData: keepPreviousData,
    meta: { silent: true },
  });
  return (
    <div>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <div className="rounded-lg border bg-card">
        {audit.isLoading && <LoadingRows />}
        {audit.isError && <ErrorState error={audit.error} onRetry={() => audit.refetch()} />}
        {audit.data && audit.data.data.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        )}
        {audit.data && audit.data.data.length > 0 && (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t('when')}</TH>
                  <TH>{t('who')}</TH>
                  <TH>{t('action')}</TH>
                  <TH className="hidden md:table-cell">{t('resource')}</TH>
                  {showTenant && <TH className="hidden lg:table-cell">{t('organization')}</TH>}
                  <TH>{t('result')}</TH>
                </tr>
              </THead>
              <TBody>
                {audit.data.data.map(a => (
                  <TR key={a.id}>
                    <TD className="whitespace-nowrap text-xs">
                      {formatDateTime(a.createdAt, locale)}
                    </TD>
                    <TD className="text-sm">{a.actorName ?? a.actorEmail ?? '—'}</TD>
                    <TD className="font-code text-xs">{a.action}</TD>
                    <TD className="hidden text-xs text-muted-foreground md:table-cell">
                      {a.resource ?? '—'}
                      {a.resourceId && ` · ${a.resourceId.slice(0, 8)}`}
                    </TD>
                    {showTenant && (
                      <TD className="hidden text-xs lg:table-cell">{a.tenantName ?? '—'}</TD>
                    )}
                    <TD>
                      <Badge tone={a.status === 'SUCCESS' ? 'success' : 'danger'}>
                        {t(a.status)}
                      </Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={audit.data.page}
              limit={audit.data.limit}
              total={audit.data.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t('note')}</p>
    </div>
  );
}
