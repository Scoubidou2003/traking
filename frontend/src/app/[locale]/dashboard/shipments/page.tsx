'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Download, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/form-controls';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
  Pagination,
} from '@/components/app/states';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { useAgencies, useCouriers, useShipments } from '@/hooks/logistics/queries';
import { logisticsApi, type ShipmentFilters } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { downloadBlob, formatDateTime } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';
import { SHIPMENT_STATUSES, type ShipmentStatus } from '@/types/logistics';

function ShipmentsContent() {
  const t = useTranslations('app.shipments');
  const ts = useTranslations('app.status');
  const tc = useTranslations('app.common');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user } = useAuthStore();
  const [searchDraft, setSearchDraft] = useState(params.get('search') ?? '');
  const [exporting, setExporting] = useState(false);

  // The URL is the source of truth: filters survive reloads and can be shared.
  const filters: ShipmentFilters = useMemo(
    () => ({
      page: Number(params.get('page') ?? 1),
      limit: 25,
      search: params.get('search') ?? undefined,
      status: (params.get('status')?.split(',').filter(Boolean) as ShipmentStatus[]) ?? undefined,
      agencyId: params.get('agencyId') ?? undefined,
      courierId: params.get('courierId') ?? undefined,
      from: params.get('from') ?? undefined,
      to: params.get('to') ?? undefined,
    }),
    [params]
  );

  const setParam = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!('page' in patch)) next.delete('page');
    router.replace(`${pathname}?${next.toString()}`);
  };

  const shipments = useShipments(filters);
  const agencies = useAgencies();
  const couriers = useCouriers();
  const hasFilters = ['search', 'status', 'agencyId', 'courierId', 'from', 'to'].some(k =>
    params.get(k)
  );

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { page: _page, limit: _limit, ...rest } = filters;
      downloadBlob(
        await logisticsApi.exportShipments(rest),
        `shipments-${new Date().toISOString().slice(0, 10)}.csv`
      );
    } catch {
      toastService.error(t('exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <>
            {can(user, Perm.SHIPMENTS_EXPORT) && (
              <Button variant="outline" onClick={exportCsv} disabled={exporting}>
                <Download /> {t('export')}
              </Button>
            )}
            {can(user, Perm.SHIPMENTS_CREATE) && (
              <Button asChild>
                <Link href="/dashboard/shipments/new">
                  <Plus /> {t('new')}
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="rounded-lg border bg-card">
        <div className="grid gap-2 border-b p-3 sm:grid-cols-2 lg:grid-cols-6">
          <form
            className="lg:col-span-2"
            onSubmit={e => {
              e.preventDefault();
              setParam({ search: searchDraft.trim() || undefined });
            }}
          >
            <Input
              type="search"
              value={searchDraft}
              onChange={e => setSearchDraft(e.target.value)}
              placeholder={
                can(user, Perm.CUSTOMERS_READ) ? t('searchPlaceholderFull') : t('searchPlaceholder')
              }
              aria-label={tc('search')}
            />
          </form>
          <Select
            aria-label={t('status')}
            value={filters.status?.[0] ?? ''}
            onChange={e => setParam({ status: e.target.value || undefined })}
          >
            <option value="">{t('allStatuses')}</option>
            {SHIPMENT_STATUSES.map(s => (
              <option key={s} value={s}>
                {ts(s)}
              </option>
            ))}
          </Select>
          <Select
            aria-label={t('agency')}
            value={filters.agencyId ?? ''}
            onChange={e => setParam({ agencyId: e.target.value || undefined })}
          >
            <option value="">{t('allAgencies')}</option>
            {agencies.data?.map(a => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.name}
              </option>
            ))}
          </Select>
          {can(user, Perm.COURIERS_READ) && (
            <Select
              aria-label={t('courier')}
              value={filters.courierId ?? ''}
              onChange={e => setParam({ courierId: e.target.value || undefined })}
            >
              <option value="">{t('allCouriers')}</option>
              {couriers.data?.map(c => (
                <option key={c.id} value={c.id}>
                  {c.displayName}
                </option>
              ))}
            </Select>
          )}
          <div className="flex items-center gap-1">
            <Input
              type="date"
              aria-label={t('from')}
              value={filters.from?.slice(0, 10) ?? ''}
              onChange={e => setParam({ from: e.target.value || undefined })}
            />
            <Input
              type="date"
              aria-label={t('to')}
              value={filters.to?.slice(0, 10) ?? ''}
              onChange={e => setParam({ to: e.target.value || undefined })}
            />
          </div>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="justify-self-start"
              onClick={() => {
                setSearchDraft('');
                router.replace(pathname);
              }}
            >
              <X /> {t('clearFilters')}
            </Button>
          )}
        </div>

        {shipments.isLoading && <LoadingRows />}
        {shipments.isError && (
          <ErrorState error={shipments.error} onRetry={() => shipments.refetch()} />
        )}
        {shipments.data && shipments.data.data.length === 0 && (
          <EmptyState
            title={hasFilters ? t('noMatch') : t('empty')}
            description={hasFilters ? t('noMatchHint') : t('emptyHint')}
          />
        )}
        {shipments.data && shipments.data.data.length > 0 && (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t('trackingNumber')}</TH>
                  <TH>{t('status')}</TH>
                  <TH>{t('recipient')}</TH>
                  <TH className="hidden md:table-cell">{t('agencies')}</TH>
                  <TH className="hidden lg:table-cell">{t('courier')}</TH>
                  <TH className="hidden sm:table-cell">{t('createdAt')}</TH>
                </tr>
              </THead>
              <TBody>
                {shipments.data.data.map(s => (
                  <TR
                    key={s.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/dashboard/shipments/${s.id}`)}
                  >
                    <TD>
                      <Link
                        href={`/dashboard/shipments/${s.id}`}
                        className="font-code font-medium hover:underline"
                      >
                        {s.trackingNumber}
                      </Link>
                      {s.externalReference && (
                        <p className="text-xs text-muted-foreground">{s.externalReference}</p>
                      )}
                      {s.bookingSource === 'ONLINE' && (
                        <span className="mt-0.5 inline-block rounded-full bg-accent px-1.5 text-[10px] font-semibold uppercase text-accent-foreground">
                          {t('online')}
                        </span>
                      )}
                    </TD>
                    <TD>
                      <ShipmentStatusBadge status={s.status} />
                    </TD>
                    <TD>
                      <p>{s.recipient.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.recipient.city} · {s.recipient.countryCode}
                      </p>
                    </TD>
                    <TD className="hidden text-xs md:table-cell">
                      {s.originAgency?.code ?? '—'} → {s.destinationAgency?.code ?? '—'}
                    </TD>
                    <TD className="hidden lg:table-cell">
                      {s.assignedCourier?.displayName ?? '—'}
                    </TD>
                    <TD className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">
                      {formatDateTime(s.createdAt, locale)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={shipments.data.page}
              limit={shipments.data.limit}
              total={shipments.data.total}
              onPage={p => setParam({ page: String(p) })}
            />
          </>
        )}
      </div>
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <Suspense>
      <ShipmentsContent />
    </Suspense>
  );
}
