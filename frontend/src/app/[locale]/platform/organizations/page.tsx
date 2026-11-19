'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import { CreateOrganizationDialog } from '@/components/platform/OrganizationDialogs';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { countryName } from '@/lib/logistics/countries';
import { formatDate } from '@/lib/logistics/format';

export default function PlatformOrganizationsPage() {
  const t = useTranslations('app.platform');
  const locale = useLocale();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const orgs = useQuery({
    queryKey: ['platform', 'orgs', search, page],
    queryFn: () => logisticsApi.platformOrganizations(search, page),
    placeholderData: keepPreviousData,
    meta: { silent: true },
  });

  return (
    <div>
      <PageHeader
        title={t('organizations')}
        description={t('organizationsSubtitle')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> {t('newOrganization')}
          </Button>
        }
      />
      <div className="rounded-lg border bg-card">
        <div className="border-b p-3">
          <Input
            type="search"
            className="max-w-sm"
            placeholder={t('searchOrganizations')}
            value={search}
            onChange={e => (setSearch(e.target.value), setPage(1))}
          />
        </div>
        {orgs.isLoading && <LoadingRows />}
        {orgs.isError && <ErrorState error={orgs.error} onRetry={() => orgs.refetch()} />}
        {orgs.data?.data.length === 0 && <EmptyState title={t('noOrganizations')} />}
        {orgs.data && orgs.data.data.length > 0 && (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t('name')}</TH>
                  <TH>{t('country')}</TH>
                  <TH>{t('state')}</TH>
                  <TH className="text-right">{t('users')}</TH>
                  <TH className="text-right">{t('shipments')}</TH>
                  <TH className="hidden md:table-cell">{t('createdAt')}</TH>
                </tr>
              </THead>
              <TBody>
                {orgs.data.data.map(o => (
                  <TR
                    key={o.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/platform/organizations/${o.id}`)}
                  >
                    <TD>
                      <Link
                        href={`/platform/organizations/${o.id}`}
                        className="font-medium hover:underline"
                      >
                        {o.name}
                      </Link>
                      <p className="font-code text-xs text-muted-foreground">{o.slug}</p>
                    </TD>
                    <TD>{countryName(o.countryCode, locale)}</TD>
                    <TD>
                      {o.isActive ? (
                        <Badge tone="success">{t('active')}</Badge>
                      ) : (
                        <Badge tone="danger">{t('suspended')}</Badge>
                      )}
                    </TD>
                    <TD className="text-right tabular-nums">{o._count.users}</TD>
                    <TD className="text-right tabular-nums">{o._count.shipments}</TD>
                    <TD className="hidden text-xs text-muted-foreground md:table-cell">
                      {formatDate(o.createdAt, locale)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={orgs.data.page}
              limit={orgs.data.limit}
              total={orgs.data.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      {creating && <CreateOrganizationDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
