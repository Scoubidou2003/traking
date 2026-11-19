'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
  Pagination,
} from '@/components/app/states';
import { TourStatusBadge } from '@/components/shipments/StatusBadge';
import { FormError } from '@/components/auth/AuthCard';
import { ProgressBar } from '@/components/app/ProgressBar';
import {
  useAgencies,
  useCouriers,
  useInvalidatingMutation,
  useTours,
} from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { apiError, formatDate, todayIso } from '@/lib/logistics/format';
import type { TourStatus } from '@/types/logistics';

const STATUSES: TourStatus[] = [
  'PLANNED',
  'READY',
  'IN_PROGRESS',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
];

export default function ToursPage() {
  const t = useTranslations('app.tours');
  const tt = useTranslations('app.tourStatus');
  const locale = useLocale();
  const router = useRouter();
  const { user } = useAuthStore();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<TourStatus | ''>('');
  const [date, setDate] = useState('');
  const [creating, setCreating] = useState(false);
  const tours = useTours({ page, status: status || undefined, date: date || undefined });

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          can(user, Perm.TOURS_MANAGE) && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> {t('new')}
            </Button>
          )
        }
      />
      <div className="rounded-lg border bg-card">
        <div className="flex flex-wrap gap-2 border-b p-3">
          <Select
            aria-label={t('status')}
            className="w-48"
            value={status}
            onChange={e => (setStatus(e.target.value as TourStatus), setPage(1))}
          >
            <option value="">{t('allStatuses')}</option>
            {STATUSES.map(s => (
              <option key={s} value={s}>
                {tt(s)}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            aria-label={t('date')}
            className="w-44"
            value={date}
            onChange={e => (setDate(e.target.value), setPage(1))}
          />
        </div>
        {tours.isLoading && <LoadingRows />}
        {tours.isError && <ErrorState error={tours.error} onRetry={() => tours.refetch()} />}
        {tours.data?.data.length === 0 && (
          <EmptyState title={t('empty')} description={t('emptyHint')} />
        )}
        {tours.data && tours.data.data.length > 0 && (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t('code')}</TH>
                  <TH>{t('status')}</TH>
                  <TH>{t('courier')}</TH>
                  <TH>{t('date')}</TH>
                  <TH>{t('progress')}</TH>
                </tr>
              </THead>
              <TBody>
                {tours.data.data.map(tour => (
                  <TR
                    key={tour.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/dashboard/tours/${tour.id}`)}
                  >
                    <TD>
                      <Link
                        href={`/dashboard/tours/${tour.id}`}
                        className="font-code font-medium hover:underline"
                      >
                        {tour.code}
                      </Link>
                    </TD>
                    <TD>
                      <TourStatusBadge status={tour.status} />
                    </TD>
                    <TD>{tour.courier.displayName}</TD>
                    <TD className="whitespace-nowrap">
                      {formatDate(tour.plannedDate, locale, 'UTC')}
                    </TD>
                    <TD>
                      <ProgressBar {...tour.progress} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={tours.data.page}
              limit={tours.data.limit}
              total={tours.data.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      {creating && <CreateTourDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateTourDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('app.tours');
  const tc = useTranslations('app.common');
  const router = useRouter();
  const couriers = useCouriers();
  const agencies = useAgencies();
  const [courierId, setCourierId] = useState('');
  const [agencyId, setAgencyId] = useState('');
  const [plannedDate, setPlannedDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  const m = useInvalidatingMutation(
    () =>
      logisticsApi.createTour({
        courierId,
        plannedDate,
        agencyId: agencyId || undefined,
        notes: notes.trim() || undefined,
      }),
    [['tours']],
    { silent: true }
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={t('new')} description={t('newHint')} closeLabel={tc('close')}>
        <form
          className="space-y-4"
          onSubmit={e => {
            e.preventDefault();
            m.mutate(undefined, { onSuccess: tour => router.push(`/dashboard/tours/${tour.id}`) });
          }}
        >
          <Field label={t('courier')} htmlFor="courier" required>
            <Select
              id="courier"
              value={courierId}
              onChange={e => setCourierId(e.target.value)}
              required
            >
              <option value="">{t('chooseCourier')}</option>
              {couriers.data
                ?.filter(c => c.isActive)
                .map(c => (
                  <option key={c.id} value={c.id}>
                    {c.displayName}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t('date')} htmlFor="date" required>
            <Input
              id="date"
              type="date"
              value={plannedDate}
              onChange={e => setPlannedDate(e.target.value)}
              required
            />
          </Field>
          <Field label={t('agency')} htmlFor="agency">
            <Select id="agency" value={agencyId} onChange={e => setAgencyId(e.target.value)}>
              <option value="">{t('courierAgency')}</option>
              {agencies.data?.map(a => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('notes')} htmlFor="notes">
            <Textarea
              id="notes"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              maxLength={500}
            />
          </Field>
          <FormError message={m.error ? apiError(m.error).message : null} />
          <Button type="submit" className="w-full" disabled={m.isPending || !courierId}>
            {t('create')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
