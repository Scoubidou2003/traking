'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/form-controls';
import { ErrorState, LoadingRows, Stat } from '@/components/app/states';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { FormError } from '@/components/auth/AuthCard';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { countryName } from '@/lib/logistics/countries';
import { apiError, formatDateTime } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';
import { SHIPMENT_STATUSES } from '@/types/logistics';

export default function PlatformOrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('app.platform');
  const locale = useLocale();
  const [statusDialog, setStatusDialog] = useState(false);
  const org = useQuery({
    queryKey: ['platform', 'org', id],
    queryFn: () => logisticsApi.platformOrganization(id),
    meta: { silent: true },
  });

  if (org.isLoading) return <LoadingRows rows={5} />;
  if (org.isError || !org.data)
    return <ErrorState error={org.error} onRetry={() => org.refetch()} />;
  const o = org.data;

  return (
    <div className="space-y-6">
      <Link
        href="/platform/organizations"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t('back')}
      </Link>
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold">{o.name}</h1>
            {o.isActive ? (
              <Badge tone="success">{t('active')}</Badge>
            ) : (
              <Badge tone="danger">{t('suspended')}</Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="font-code">{o.slug}</span> · {countryName(o.countryCode, locale)} ·{' '}
            {o.timezone} · {o.defaultCurrency}
          </p>
          {o.suspendedReason && (
            <p className="mt-1 text-sm text-destructive">
              {t('suspendedOn', { date: formatDateTime(o.suspendedAt, locale) })} —{' '}
              {o.suspendedReason}
            </p>
          )}
        </div>
        <Button
          variant={o.isActive ? 'destructive' : 'default'}
          onClick={() => setStatusDialog(true)}
        >
          {o.isActive ? t('suspend') : t('reactivate')}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t('users')} value={o.stats.users} />
        <Stat label={t('couriers')} value={o.stats.couriers} />
        <Stat label={t('activeTours')} value={o.stats.activeTours} />
        <Stat
          label={t('shipments')}
          value={Object.values(o.stats.shipmentsByStatus).reduce((a, b) => a + (b ?? 0), 0)}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('shipmentsByStatus')}</h2>
          <div className="space-y-1.5">
            {SHIPMENT_STATUSES.filter(s => o.stats.shipmentsByStatus[s]).map(s => (
              <div key={s} className="flex items-center justify-between">
                <ShipmentStatusBadge status={s} />
                <span className="tabular-nums text-sm">{o.stats.shipmentsByStatus[s]}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('owners')}</h2>
          <ul className="space-y-2 text-sm">
            {o.owners.map(owner => (
              <li key={owner.id} className="flex justify-between gap-2">
                <span>{owner.email}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(owner.lastLoginAt, locale)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">{t('dataBoundary')}</p>
        </section>
      </div>
      {statusDialog && (
        <StatusDialog id={id} active={o.isActive} onClose={() => setStatusDialog(false)} />
      )}
    </div>
  );
}

/** Suspension is a sensitive action: the API requires a fresh password check (step-up). */
function StatusDialog({
  id,
  active,
  onClose,
}: {
  id: string;
  active: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('app.platform');
  const tc = useTranslations('app.common');
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await logisticsApi.stepUp(password);
      await logisticsApi.setOrganizationStatus(id, {
        active: !active,
        reason: reason.trim() || undefined,
      });
      await qc.invalidateQueries({ queryKey: ['platform'] });
      toastService.success(active ? t('suspendedToast') : t('reactivatedToast'));
      onClose();
    } catch (err) {
      setError(apiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent
        title={active ? t('suspend') : t('reactivate')}
        description={active ? t('suspendHint') : undefined}
        closeLabel={tc('close')}
      >
        <form
          className="space-y-4"
          onSubmit={e => {
            e.preventDefault();
            void submit();
          }}
        >
          {active && (
            <Field label={t('reason')} htmlFor="reason" required>
              <Textarea
                id="reason"
                value={reason}
                onChange={e => setReason(e.target.value)}
                required
                maxLength={300}
              />
            </Field>
          )}
          <Field label={t('confirmPassword')} htmlFor="pw" hint={t('stepUpHint')} required>
            <Input
              id="pw"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />
          </Field>
          <FormError message={error} />
          <Button
            type="submit"
            variant={active ? 'destructive' : 'default'}
            className="w-full"
            disabled={busy || !password || (active && !reason.trim())}
          >
            {tc('confirm')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
