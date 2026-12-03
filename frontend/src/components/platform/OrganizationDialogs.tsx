'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, MailWarning, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Select } from '@/components/ui/form-controls';
import { TemporaryPasswordNotice } from '@/components/app/states';
import { FormError } from '@/components/auth/AuthCard';
import { CountrySelect } from '@/components/app/CountrySelect';
import { useCountries, useInvalidatingMutation } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError } from '@/lib/logistics/format';
import type { CountryInfo } from '@/lib/logistics/countries';
import type { ContactMessage, OrganizationFields } from '@/types/logistics';

export function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^[^a-z]+/, '')
    .slice(0, 60);
}

/** France by default; choosing another country fills in its time zone and currency. */
const DEFAULT_FIELDS: OrganizationFields = {
  name: '',
  slug: '',
  countryCode: 'FR',
  timezone: 'Europe/Paris',
  defaultCurrency: 'EUR',
  defaultLocale: 'fr',
};

/** Country of an international number (+237… → CM), longest dialling code first. */
function countryOfPhone(phone: string | null, countries: CountryInfo[]) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (!digits) return undefined;
  return [...countries]
    .filter(c => c.dial && digits.startsWith(c.dial))
    .sort((a, b) => b.dial.length - a.dial.length)[0];
}

/** Name, identifier, country, language, time zone and currency of an organization. */
function OrganizationFieldsForm({
  value: f,
  onChange,
}: {
  value: OrganizationFields;
  onChange: (next: OrganizationFields) => void;
}) {
  const t = useTranslations('app.platform');
  const set =
    (k: keyof OrganizationFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      onChange({ ...f, [k]: e.target.value });
  return (
    <>
      <Field label={t('name')} htmlFor="name" required>
        <Input
          id="name"
          value={f.name}
          required
          onChange={e => onChange({ ...f, name: e.target.value, slug: slugify(e.target.value) })}
        />
      </Field>
      <Field label={t('slug')} htmlFor="slug" required hint={t('slugHint')}>
        <Input
          id="slug"
          value={f.slug}
          onChange={set('slug')}
          required
          pattern="[a-z][a-z0-9\-]{1,62}"
        />
      </Field>
      <Field label={t('country')} htmlFor="country">
        <CountrySelect
          id="country"
          value={f.countryCode}
          onChange={(code, c) =>
            onChange({
              ...f,
              countryCode: code,
              timezone: c?.timezone ?? f.timezone,
              defaultCurrency: c?.currency ?? f.defaultCurrency,
            })
          }
        />
      </Field>
      <Field label={t('language')} htmlFor="lang">
        <Select id="lang" value={f.defaultLocale} onChange={set('defaultLocale')}>
          <option value="fr">Français</option>
          <option value="en">English</option>
        </Select>
      </Field>
      <Field label={t('timezone')} htmlFor="tz">
        <Input id="tz" value={f.timezone} onChange={set('timezone')} />
      </Field>
      <Field label={t('currency')} htmlFor="cur">
        <Input id="cur" value={f.defaultCurrency} maxLength={3} onChange={set('defaultCurrency')} />
      </Field>
    </>
  );
}

function trimmed(f: OrganizationFields): OrganizationFields {
  return { ...f, name: f.name.trim(), defaultCurrency: f.defaultCurrency.trim().toUpperCase() };
}

/** Platform console: open a company space and its owner account from scratch. */
export function CreateOrganizationDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('app.platform');
  const tc = useTranslations('app.common');
  const [org, setOrg] = useState<OrganizationFields>(DEFAULT_FIELDS);
  const [owner, setOwner] = useState({ email: '', firstName: '', lastName: '' });
  const setO = (k: keyof typeof owner) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setOwner(x => ({ ...x, [k]: e.target.value }));
  const m = useInvalidatingMutation(
    () =>
      logisticsApi.createPlatformOrganization({
        ...trimmed(org),
        owner: {
          email: owner.email.trim(),
          firstName: owner.firstName.trim(),
          lastName: owner.lastName.trim(),
        },
      }),
    [['platform']],
    { silent: true }
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent
        title={t('newOrganization')}
        description={t('newOrganizationHint')}
        closeLabel={tc('close')}
      >
        {m.data ? (
          <div className="space-y-4">
            <p className="text-sm">
              {t('organizationCreated', { name: m.data.organization.name })}
            </p>
            <TemporaryPasswordNotice
              email={m.data.owner.email}
              password={m.data.owner.temporaryPassword}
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
            <OrganizationFieldsForm value={org} onChange={setOrg} />
            <p className="pt-2 text-sm font-medium sm:col-span-2">{t('owner')}</p>
            <Field label={t('firstName')} htmlFor="ofn" required>
              <Input id="ofn" value={owner.firstName} onChange={setO('firstName')} required />
            </Field>
            <Field label={t('lastName')} htmlFor="oln" required>
              <Input id="oln" value={owner.lastName} onChange={setO('lastName')} required />
            </Field>
            <Field label={t('email')} htmlFor="oem" required className="sm:col-span-2">
              <Input id="oem" type="email" value={owner.email} onChange={setO('email')} required />
            </Field>
            <div className="sm:col-span-2">
              <FormError message={m.error ? apiError(m.error).message : null} />
            </div>
            <Button
              type="submit"
              className="sm:col-span-2"
              disabled={m.isPending || !org.countryCode}
            >
              {t('createOrganization')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Approve a business account request: the company is created from the request
 * and the requester becomes its owner. An individual account under the same
 * email is converted (same login and password); otherwise a new account is
 * opened. The requester is told by email either way.
 */
export function ApproveBusinessRequestDialog({
  request,
  onClose,
}: {
  request: ContactMessage;
  onClose: () => void;
}) {
  const t = useTranslations('app.platform');
  const tc = useTranslations('app.common');
  const { countries } = useCountries();
  const converting =
    request.account?.matchedBy === 'EMAIL' && request.account.kind === 'INDIVIDUAL';
  const [org, setOrg] = useState<OrganizationFields | null>(null);
  const [first, ...rest] = request.name.trim().split(/\s+/);
  const [owner, setOwner] = useState({ firstName: first ?? '', lastName: rest.join(' ') });

  // Prefilled once the country list is known (country, time zone and currency from the phone).
  const country = countryOfPhone(request.phone, countries);
  const fields: OrganizationFields = org ?? {
    ...DEFAULT_FIELDS,
    name: request.company ?? '',
    slug: slugify(request.company ?? ''),
    ...(country && {
      countryCode: country.code,
      timezone: country.timezone,
      defaultCurrency: country.currency,
    }),
  };

  const m = useInvalidatingMutation(
    () =>
      logisticsApi.approveBusinessRequest(request.id, {
        ...trimmed(fields),
        ...(!converting && {
          owner: { firstName: owner.firstName.trim(), lastName: owner.lastName.trim() },
        }),
      }),
    [['platform']],
    { silent: true }
  );

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent
        title={t('approveTitle')}
        description={t('approveHint')}
        closeLabel={tc('close')}
      >
        {m.data ? (
          <div className="space-y-4">
            <p className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              {m.data.owner.converted
                ? t('approvedConverted', {
                    name: m.data.organization.name,
                    email: m.data.owner.email,
                  })
                : t('organizationCreated', { name: m.data.organization.name })}
            </p>
            {m.data.owner.temporaryPassword && (
              <TemporaryPasswordNotice
                email={m.data.owner.email}
                password={m.data.owner.temporaryPassword}
              />
            )}
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              {m.data.emailSent ? (
                <>
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  {t('approvedEmailSent', { email: m.data.owner.email })}
                </>
              ) : (
                <>
                  <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  {t('approvedEmailFailed')}
                </>
              )}
            </p>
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
            <OrganizationFieldsForm value={fields} onChange={setOrg} />
            <p className="pt-2 text-sm font-medium sm:col-span-2">{t('owner')}</p>
            {converting ? (
              <p className="flex items-start gap-2 rounded-lg border border-brand/30 bg-accent/40 p-3 text-sm sm:col-span-2">
                <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                {t('approveConvertNotice', { email: request.email })}
              </p>
            ) : (
              <>
                <Field label={t('firstName')} htmlFor="ofn" required>
                  <Input
                    id="ofn"
                    value={owner.firstName}
                    onChange={e => setOwner(x => ({ ...x, firstName: e.target.value }))}
                    required
                  />
                </Field>
                <Field label={t('lastName')} htmlFor="oln" required>
                  <Input
                    id="oln"
                    value={owner.lastName}
                    onChange={e => setOwner(x => ({ ...x, lastName: e.target.value }))}
                    required
                  />
                </Field>
                <Field label={t('email')} htmlFor="oem" className="sm:col-span-2">
                  <Input id="oem" type="email" value={request.email} readOnly />
                </Field>
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  {t('approveNewAccountNotice')}
                </p>
              </>
            )}
            <div className="sm:col-span-2">
              <FormError message={m.error ? apiError(m.error).message : null} />
            </div>
            <Button
              type="submit"
              className="sm:col-span-2"
              disabled={m.isPending || !fields.countryCode}
            >
              {t('approveSubmit')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
