'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Select } from '@/components/ui/form-controls';
import { Badge } from '@/components/ui/badge';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ErrorState, LoadingRows, PageHeader } from '@/components/app/states';
import { FormError } from '@/components/auth/AuthCard';
import {
  lk,
  useCountries,
  useInvalidatingMutation,
  useOrganization,
} from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { countryFlag } from '@/lib/logistics/countries';
import { CountrySelect } from '@/components/app/CountrySelect';
import { apiError, formatDateTime } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';
import type { Organization, ProofPolicy } from '@/types/logistics';

const POLICIES: ProofPolicy[] = [
  'SIGNATURE_OR_PHOTO',
  'SIGNATURE',
  'PHOTO',
  'SIGNATURE_AND_PHOTO',
  'NONE',
];

export default function SettingsPage() {
  const t = useTranslations('app.settings');
  const { user } = useAuthStore();
  const org = useOrganization();
  if (org.isLoading) return <LoadingRows rows={6} />;
  if (org.isError || !org.data)
    return <ErrorState error={org.error} onRetry={() => org.refetch()} />;
  const editable = can(user, Perm.ORG_MANAGE);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t('title')} description={editable ? t('subtitle') : t('readOnly')} />
      {/* Keyed on the saved values: a refetch after saving re-seeds the form. */}
      <SettingsForm key={JSON.stringify(org.data)} org={org.data} editable={editable} />
      {editable && <NotificationLogCard />}
    </div>
  );
}

function SettingsForm({ org, editable }: { org: Organization; editable: boolean }) {
  const t = useTranslations('app.settings');
  const tc = useTranslations('app.common');
  const { countries, find } = useCountries();
  const [f, setF] = useState(org);
  const m = useInvalidatingMutation(
    () =>
      logisticsApi.updateOrganization({
        name: f.name,
        countryCode: f.countryCode,
        timezone: f.timezone,
        defaultLocale: f.defaultLocale,
        defaultCurrency: f.defaultCurrency,
        settings: f.settings,
      }),
    [lk.org, ['courier', 'me']],
    { silent: true }
  );
  const zones = Intl.supportedValuesOf?.('timeZone') ?? [f.timezone];
  // Currencies in use somewhere in the world, from the API country list.
  const currencies = [...new Set([f.defaultCurrency, ...countries.map(c => c.currency)])].sort();
  const served = f.settings.publicBooking.servedCountries;
  const s = f.settings;
  const setS = (patch: Partial<typeof s>) =>
    setF(x => ({ ...x, settings: { ...x.settings, ...patch } }));

  return (
    <form
      className="space-y-6"
      onSubmit={e => {
        e.preventDefault();
        m.mutate(undefined, { onSuccess: () => toastService.success(t('saved')) });
      }}
    >
      <fieldset disabled={!editable} className="space-y-4 rounded-lg border bg-card p-5">
        <legend className="px-1 font-medium">{t('company')}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('name')} htmlFor="name">
            <Input id="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label={t('country')} htmlFor="country" hint={t('countryHint')}>
            <CountrySelect
              id="country"
              value={f.countryCode}
              onChange={(code, c) =>
                setF(x => ({
                  ...x,
                  countryCode: code,
                  timezone: c?.timezone ?? x.timezone,
                  defaultCurrency: c?.currency ?? x.defaultCurrency,
                }))
              }
            />
          </Field>
          <Field label={t('timezone')} htmlFor="tz" hint={t('timezoneHint')}>
            <Select
              id="tz"
              value={f.timezone}
              onChange={e => setF({ ...f, timezone: e.target.value })}
            >
              {zones.map(z => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('currency')} htmlFor="currency">
            <Select
              id="currency"
              value={f.defaultCurrency}
              onChange={e => setF({ ...f, defaultCurrency: e.target.value })}
            >
              {currencies.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('language')} htmlFor="lang" hint={t('languageHint')}>
            <Select
              id="lang"
              value={f.defaultLocale}
              onChange={e => setF({ ...f, defaultLocale: e.target.value })}
            >
              <option value="fr">Français</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <Field label={t('trackingPrefix')} htmlFor="prefix" hint={t('trackingPrefixHint')}>
            <Input
              id="prefix"
              value={s.trackingPrefix}
              maxLength={6}
              onChange={e =>
                setS({ trackingPrefix: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })
              }
            />
          </Field>
        </div>
      </fieldset>

      <fieldset disabled={!editable} className="space-y-4 rounded-lg border bg-card p-5">
        <legend className="px-1 font-medium">{t('delivery')}</legend>
        <Field label={t('proofPolicy')} htmlFor="policy" hint={t('proofPolicyHint')}>
          <Select
            id="policy"
            value={s.proofPolicy}
            onChange={e => setS({ proofPolicy: e.target.value as ProofPolicy })}
          >
            {POLICIES.map(p => (
              <option key={p} value={p}>
                {t(`policies.${p}`)}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={s.requireRecipientName}
            onChange={e => setS({ requireRecipientName: e.target.checked })}
          />
          {t('requireRecipientName')}
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4"
            checked={s.liveTrackingRequiresCode}
            onChange={e => setS({ liveTrackingRequiresCode: e.target.checked })}
          />
          <span>
            {t('liveTrackingRequiresCode')}
            <span className="block text-xs text-muted-foreground">
              {t('liveTrackingRequiresCodeHint')}
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset disabled={!editable} className="space-y-4 rounded-lg border bg-card p-5">
        <legend className="px-1 font-medium">{t('notifications')}</legend>
        <p className="text-sm text-muted-foreground">{t('notificationsHint')}</p>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={s.notifications.email}
            onChange={e => setS({ notifications: { ...s.notifications, email: e.target.checked } })}
          />
          {t('notifyEmail')}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={s.notifications.sms}
            onChange={e => setS({ notifications: { ...s.notifications, sms: e.target.checked } })}
          />
          {t('notifySms')}
        </label>
      </fieldset>

      <fieldset disabled={!editable} className="space-y-4 rounded-lg border bg-card p-5">
        <legend className="px-1 font-medium">{t('onlineBooking')}</legend>
        <p className="text-sm text-muted-foreground">{t('onlineBookingHint')}</p>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={s.publicBooking.enabled}
            onChange={e =>
              setS({ publicBooking: { ...s.publicBooking, enabled: e.target.checked } })
            }
          />
          {t('acceptOnline')}
        </label>
        <div>
          <p className="mb-2 text-sm font-medium">{t('servedCountries')}</p>
          <div className="flex flex-wrap items-center gap-2">
            {served.map(code => (
              <button
                key={code}
                type="button"
                onClick={() =>
                  setS({
                    publicBooking: {
                      ...s.publicBooking,
                      servedCountries: served.filter(x => x !== code),
                    },
                  })
                }
                aria-label={t('removeCountry', { country: find(code)?.name ?? code })}
                className="inline-flex items-center gap-1.5 rounded-full border border-brand bg-accent px-3 py-1 text-xs text-accent-foreground hover:bg-accent/70"
              >
                <span aria-hidden="true">{countryFlag(code)}</span> {find(code)?.name ?? code}
                <X className="h-3 w-3" />
              </button>
            ))}
            <CountrySelect
              value=""
              exclude={served}
              placeholder={t('addCountry')}
              aria-label={t('addCountry')}
              className="h-8 w-56 rounded-full text-xs"
              onChange={code =>
                code &&
                setS({ publicBooking: { ...s.publicBooking, servedCountries: [...served, code] } })
              }
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          {(
            [
              ['base', 0.1],
              ['perKg', 0.1],
              ['expressMultiplier', 0.1],
              ['relayDiscountPct', 1],
              ['standardDays', 1],
              ['expressDays', 1],
              ['maxWeightKg', 1],
            ] as const
          ).map(([k, step]) => (
            <Field
              key={k}
              label={t(`tariff.${k}`, { currency: f.defaultCurrency })}
              htmlFor={`pb-${k}`}
            >
              <Input
                id={`pb-${k}`}
                type="number"
                step={step}
                min={0}
                value={s.publicBooking[k]}
                onChange={e =>
                  setS({ publicBooking: { ...s.publicBooking, [k]: Number(e.target.value) } })
                }
              />
            </Field>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t('tariffFormula')}</p>
      </fieldset>
      <fieldset disabled={!editable} className="space-y-4 rounded-lg border bg-card p-5">
        <legend className="px-1 font-medium">{t('privacy')}</legend>
        <Field label={t('locationRetention')} htmlFor="retention" hint={t('locationRetentionHint')}>
          <Input
            id="retention"
            type="number"
            min={1}
            max={365}
            value={s.locationRetentionDays}
            onChange={e => setS({ locationRetentionDays: Number(e.target.value) })}
            className="w-32"
          />
        </Field>
      </fieldset>

      {editable && (
        <div className="flex items-center justify-end gap-3">
          <FormError message={m.error ? apiError(m.error).message : null} />
          <Button type="submit" disabled={m.isPending}>
            {tc('save')}
          </Button>
        </div>
      )}
    </form>
  );
}

function NotificationLogCard() {
  const t = useTranslations('app.settings');
  const locale = useLocale();
  const log = useQuery({
    queryKey: ['notifications'],
    queryFn: () => logisticsApi.notifications(1),
    meta: { silent: true },
  });
  const tone = { SENT: 'success', PENDING: 'info', FAILED: 'danger', SKIPPED: 'neutral' } as const;
  return (
    <section className="rounded-lg border bg-card">
      <h2 className="border-b px-5 py-3 font-medium">{t('notificationLog')}</h2>
      {log.isLoading && <LoadingRows rows={2} />}
      {log.isError && <ErrorState error={log.error} />}
      {log.data?.data.length === 0 && (
        <p className="p-5 text-sm text-muted-foreground">{t('noNotifications')}</p>
      )}
      {log.data && log.data.data.length > 0 && (
        <Table>
          <THead>
            <tr>
              <TH>{t('when')}</TH>
              <TH>{t('channel')}</TH>
              <TH>{t('shipment')}</TH>
              <TH>{t('status')}</TH>
            </tr>
          </THead>
          <TBody>
            {log.data.data.map(n => (
              <TR key={n.id}>
                <TD className="whitespace-nowrap text-xs">{formatDateTime(n.createdAt, locale)}</TD>
                <TD>{n.channel}</TD>
                <TD className="font-code text-xs">{n.shipment?.trackingNumber ?? '—'}</TD>
                <TD>
                  <Badge tone={tone[n.status]}>{t(`notificationStatus.${n.status}`)}</Badge>
                  {n.lastError && (
                    <p className="mt-1 text-xs text-muted-foreground">{n.lastError}</p>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </section>
  );
}
