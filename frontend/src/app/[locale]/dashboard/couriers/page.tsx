'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Select } from '@/components/ui/form-controls';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
  TemporaryPasswordNotice,
} from '@/components/app/states';
import { TourStatusBadge } from '@/components/shipments/StatusBadge';
import { FormError } from '@/components/auth/AuthCard';
import {
  useAgencies,
  useCouriers,
  useInvalidatingMutation,
  useCountries,
  useOrganization,
} from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { toE164 } from '@/lib/logistics/countries';
import { apiError, formatDateTime } from '@/lib/logistics/format';

export default function CouriersPage() {
  const t = useTranslations('app.couriers');
  const locale = useLocale();
  const router = useRouter();
  const { user } = useAuthStore();
  const couriers = useCouriers();
  const [creating, setCreating] = useState(false);

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          can(user, Perm.COURIERS_MANAGE) && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> {t('new')}
            </Button>
          )
        }
      />
      <div className="rounded-lg border bg-card">
        {couriers.isLoading && <LoadingRows />}
        {couriers.isError && (
          <ErrorState error={couriers.error} onRetry={() => couriers.refetch()} />
        )}
        {couriers.data?.length === 0 && (
          <EmptyState title={t('empty')} description={t('emptyHint')} />
        )}
        {couriers.data && couriers.data.length > 0 && (
          <Table>
            <THead>
              <tr>
                <TH>{t('name')}</TH>
                <TH>{t('state')}</TH>
                <TH className="hidden md:table-cell">{t('agency')}</TH>
                <TH>{t('currentTour')}</TH>
                <TH className="hidden sm:table-cell">{t('openMissions')}</TH>
                <TH className="hidden lg:table-cell">{t('lastLogin')}</TH>
              </tr>
            </THead>
            <TBody>
              {couriers.data.map(c => (
                <TR
                  key={c.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`/dashboard/couriers/${c.id}`)}
                >
                  <TD>
                    <Link
                      href={`/dashboard/couriers/${c.id}`}
                      className="font-medium hover:underline"
                    >
                      {c.displayName}
                    </Link>
                    <p className="text-xs text-muted-foreground">{c.phone ?? c.user.email}</p>
                  </TD>
                  <TD>
                    {!c.isActive ? (
                      <Badge>{t('inactive')}</Badge>
                    ) : c.user.mustChangePassword ? (
                      <Badge tone="warning">{t('pendingFirstLogin')}</Badge>
                    ) : (
                      <Badge tone="success">{t('active')}</Badge>
                    )}
                  </TD>
                  <TD className="hidden md:table-cell">{c.agency?.code ?? '—'}</TD>
                  <TD>
                    {c.activeTour ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="font-code text-xs">{c.activeTour.code}</span>
                        <TourStatusBadge status={c.activeTour.status} />
                      </span>
                    ) : (
                      '—'
                    )}
                  </TD>
                  <TD className="hidden tabular-nums sm:table-cell">{c.openMissions ?? 0}</TD>
                  <TD className="hidden text-xs text-muted-foreground lg:table-cell">
                    {formatDateTime(c.user.lastLoginAt, locale)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>
      {creating && <CreateCourierDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateCourierDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('app.couriers');
  const tc = useTranslations('app.common');
  const org = useOrganization();
  const { find: findCountry } = useCountries();
  const agencies = useAgencies();
  const [form, setForm] = useState({
    email: '',
    firstName: '',
    lastName: '',
    phone: '',
    vehicleType: '',
    agencyId: '',
  });
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm(f => ({ ...f, [k]: e.target.value }));
  const phone = form.phone ? toE164(form.phone, findCountry(org.data?.countryCode)) : null;
  const m = useInvalidatingMutation(
    () =>
      logisticsApi.createCourier({
        email: form.email.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: phone ?? undefined,
        vehicleType: form.vehicleType.trim() || undefined,
        agencyId: form.agencyId || undefined,
      }),
    [['couriers']],
    { silent: true }
  );

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={t('new')} description={t('newHint')} closeLabel={tc('close')}>
        {m.data ? (
          <div className="space-y-4">
            <TemporaryPasswordNotice
              email={form.email.trim()}
              password={m.data.temporaryPassword}
            />
            <Button className="w-full" onClick={onClose}>
              {tc('done')}
            </Button>
          </div>
        ) : (
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={e => {
              e.preventDefault();
              m.mutate(undefined);
            }}
          >
            <Field label={t('firstName')} htmlFor="firstName" required>
              <Input id="firstName" value={form.firstName} onChange={set('firstName')} required />
            </Field>
            <Field label={t('lastName')} htmlFor="lastName" required>
              <Input id="lastName" value={form.lastName} onChange={set('lastName')} required />
            </Field>
            <Field
              label={t('email')}
              htmlFor="email"
              required
              hint={t('emailHint')}
              className="sm:col-span-2"
            >
              <Input id="email" type="email" value={form.email} onChange={set('email')} required />
            </Field>
            <Field
              label={t('phone')}
              htmlFor="phone"
              error={form.phone && !phone ? t('invalidPhone') : undefined}
            >
              <Input id="phone" type="tel" value={form.phone} onChange={set('phone')} />
            </Field>
            <Field label={t('vehicle')} htmlFor="vehicleType">
              <Input id="vehicleType" value={form.vehicleType} onChange={set('vehicleType')} />
            </Field>
            <Field label={t('agency')} htmlFor="agencyId" className="sm:col-span-2">
              <Select id="agencyId" value={form.agencyId} onChange={set('agencyId')}>
                <option value="">—</option>
                {agencies.data?.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <FormError message={m.error ? apiError(m.error).message : null} />
            </div>
            <Button
              type="submit"
              className="sm:col-span-2"
              disabled={m.isPending || (!!form.phone && !phone)}
            >
              {t('create')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
