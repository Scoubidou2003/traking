'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, LocateFixed, Pencil, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/form-controls';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/app/states';
import { FormError } from '@/components/auth/AuthCard';
import {
  useAgencies,
  useCountries,
  useInvalidatingMutation,
  useOrganization,
} from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { DEFAULT_COUNTRY, toE164 } from '@/lib/logistics/countries';
import { CountrySelect } from '@/components/app/CountrySelect';
import { apiError } from '@/lib/logistics/format';
import type { Agency } from '@/types/logistics';

export default function AgenciesPage() {
  const t = useTranslations('app.agencies');
  const { user } = useAuthStore();
  const agencies = useAgencies(true);
  const [editing, setEditing] = useState<Agency | 'new' | null>(null);
  const manage = can(user, Perm.AGENCIES_MANAGE);

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          manage && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> {t('new')}
            </Button>
          )
        }
      />
      <div className="rounded-lg border bg-card">
        {agencies.isLoading && <LoadingRows />}
        {agencies.isError && (
          <ErrorState error={agencies.error} onRetry={() => agencies.refetch()} />
        )}
        {agencies.data?.length === 0 && (
          <EmptyState title={t('empty')} description={t('emptyHint')} />
        )}
        {agencies.data && agencies.data.length > 0 && (
          <Table>
            <THead>
              <tr>
                <TH>{t('code')}</TH>
                <TH>{t('name')}</TH>
                <TH>{t('city')}</TH>
                <TH className="hidden md:table-cell">{t('contact')}</TH>
                <TH>{t('state')}</TH>
                {manage && <TH />}
              </tr>
            </THead>
            <TBody>
              {agencies.data.map(a => (
                <TR key={a.id}>
                  <TD className="font-code font-medium">{a.code}</TD>
                  <TD>{a.name}</TD>
                  <TD>
                    {a.city} · {a.countryCode}
                  </TD>
                  <TD className="hidden text-xs text-muted-foreground md:table-cell">
                    {[a.phone, a.email].filter(Boolean).join(' · ') || '—'}
                  </TD>
                  <TD>
                    {a.isActive ? (
                      <Badge tone="success">{t('active')}</Badge>
                    ) : (
                      <Badge>{t('inactive')}</Badge>
                    )}
                  </TD>
                  {manage && (
                    <TD className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('edit')}
                        onClick={() => setEditing(a)}
                      >
                        <Pencil />
                      </Button>
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>
      {editing && (
        <AgencyDialog
          agency={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/**
 * A coordinate in decimal degrees: "48.8809", "48,8809" (French comma) or
 * " 2.3553 ". Empty → undefined; anything else → NaN (shown as an error).
 */
function parseCoord(raw: string, max: number): number | undefined {
  const v = raw.trim().replace(',', '.');
  if (!v) return undefined;
  const n = /^[-+]?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
  return Math.abs(n) <= max ? n : NaN;
}

// With a comma between them, both must use a dot: "48,8809" alone is one number.
const NUM_DOT = '[-+]?\\d+\\.\\d+';
const NUM_ANY = '[-+]?\\d+(?:[.,]\\d+)?';
/** "48.8809, 2.3553" / "48,8809; 2,3553" / "48.8809 2.3553" → both coordinates.
 *  A lone "48,8809" stays a single French-decimal number. */
const PAIRS = [
  new RegExp(`^\\s*(${NUM_DOT})\\s*,\\s*(${NUM_DOT})\\s*$`),
  new RegExp(`^\\s*(${NUM_ANY})\\s*(?:;|\\s)\\s*(${NUM_ANY})\\s*$`),
];
function splitPair(raw: string): [string, string] | null {
  for (const re of PAIRS) {
    const m = raw.match(re);
    if (m) return [m[1].replace(',', '.'), m[2].replace(',', '.')];
  }
  return null;
}

function AgencyDialog({ agency, onClose }: { agency: Agency | null; onClose: () => void }) {
  const t = useTranslations('app.agencies');
  const tc = useTranslations('app.common');
  const { find: findCountry } = useCountries();
  const org = useOrganization();
  const [f, setF] = useState({
    name: agency?.name ?? '',
    code: agency?.code ?? '',
    addressLine1: agency?.addressLine1 ?? '',
    city: agency?.city ?? '',
    postalCode: agency?.postalCode ?? '',
    countryCode: agency?.countryCode ?? org.data?.countryCode ?? DEFAULT_COUNTRY,
    phone: agency?.phone ?? '',
    email: agency?.email ?? '',
    latitude: agency?.latitude?.toString() ?? '',
    longitude: agency?.longitude?.toString() ?? '',
    isActive: agency?.isActive ?? true,
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF(x => ({ ...x, [k]: e.target.value }));
  // Pasting "48.8809, 2.3553" in either field fills both.
  const setCoord = (k: 'latitude' | 'longitude') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const pair = splitPair(e.target.value);
    setF(x => (pair ? { ...x, latitude: pair[0], longitude: pair[1] } : { ...x, [k]: e.target.value }));
  };
  const lat = parseCoord(f.latitude, 90);
  const lng = parseCoord(f.longitude, 180);
  const badLat = Number.isNaN(lat);
  const badLng = Number.isNaN(lng);
  // Both or neither: one coordinate alone does not place anything.
  const half = !badLat && !badLng && (lat === undefined) !== (lng === undefined);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const locate = async () => {
    setLocating(true);
    setLocateError(null);
    try {
      const q = [f.addressLine1, [f.postalCode, f.city].filter(Boolean).join(' ')]
        .map(x => x.trim())
        .filter(Boolean)
        .join(', ');
      const found = (await logisticsApi.geoSearch(q)).find(
        a => !a.countryCode || !f.countryCode || a.countryCode === f.countryCode
      );
      if (!found) setLocateError(t('locateNotFound'));
      else {
        setF(x => ({
          ...x,
          latitude: found.latitude.toFixed(6),
          longitude: found.longitude.toFixed(6),
        }));
      }
    } catch (err) {
      setLocateError(apiError(err).message);
    } finally {
      setLocating(false);
    }
  };
  const phone = f.phone ? toE164(f.phone, findCountry(f.countryCode)) : null;
  const body = {
    name: f.name.trim(),
    code: f.code.trim().toUpperCase(),
    addressLine1: f.addressLine1.trim() || undefined,
    city: f.city.trim(),
    postalCode: f.postalCode.trim() || undefined,
    countryCode: f.countryCode,
    phone: phone ?? undefined,
    email: f.email.trim() || undefined,
    latitude: lat,
    longitude: lng,
    ...(agency && { isActive: f.isActive }),
  } as Partial<Agency>;
  const m = useInvalidatingMutation(
    () => (agency ? logisticsApi.updateAgency(agency.id, body) : logisticsApi.createAgency(body)),
    [['agencies']],
    { silent: true }
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={agency ? t('edit') : t('new')} closeLabel={tc('close')}>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={e => {
            e.preventDefault();
            m.mutate(undefined, { onSuccess: onClose });
          }}
        >
          <Field label={t('name')} htmlFor="name" required>
            <Input id="name" value={f.name} onChange={set('name')} required />
          </Field>
          <Field label={t('code')} htmlFor="code" required hint={t('codeHint')}>
            <Input id="code" value={f.code} onChange={set('code')} required className="uppercase" />
          </Field>
          <Field label={t('address')} htmlFor="addressLine1" className="sm:col-span-2">
            <Input id="addressLine1" value={f.addressLine1} onChange={set('addressLine1')} />
          </Field>
          <Field label={t('city')} htmlFor="city" required>
            <Input id="city" value={f.city} onChange={set('city')} required />
          </Field>
          <Field label={t('postalCode')} htmlFor="postalCode">
            <Input id="postalCode" value={f.postalCode} onChange={set('postalCode')} />
          </Field>
          <Field label={t('country')} htmlFor="countryCode">
            <CountrySelect
              id="countryCode"
              value={f.countryCode}
              onChange={code => setF(x => ({ ...x, countryCode: code }))}
            />
          </Field>
          <Field
            label={t('phone')}
            htmlFor="phone"
            error={f.phone && !phone ? t('invalidPhone') : undefined}
          >
            <Input id="phone" type="tel" value={f.phone} onChange={set('phone')} />
          </Field>
          <Field label={t('email')} htmlFor="email" className="sm:col-span-2">
            <Input id="email" type="email" value={f.email} onChange={set('email')} />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
            <p className="text-sm font-medium">{t('position')}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={locate}
              disabled={locating || !f.city.trim()}
            >
              {locating ? <Loader2 className="animate-spin" /> : <LocateFixed />} {t('locate')}
            </Button>
          </div>
          <Field
            label={t('latitude')}
            htmlFor="latitude"
            error={badLat ? t('badLatitude') : undefined}
          >
            <Input
              id="latitude"
              inputMode="decimal"
              placeholder="48.880900"
              value={f.latitude}
              onChange={setCoord('latitude')}
            />
          </Field>
          <Field
            label={t('longitude')}
            htmlFor="longitude"
            error={badLng ? t('badLongitude') : half ? t('bothCoords') : undefined}
          >
            <Input
              id="longitude"
              inputMode="decimal"
              placeholder="2.355300"
              value={f.longitude}
              onChange={setCoord('longitude')}
            />
          </Field>
          <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">
            {t('coordsHint')}
          </p>
          {locateError && (
            <p className="-mt-2 text-xs text-destructive sm:col-span-2">{locateError}</p>
          )}
          {agency && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={f.isActive}
                onChange={e => setF(x => ({ ...x, isActive: e.target.checked }))}
                className="h-4 w-4"
              />
              {t('activeLabel')}
            </label>
          )}
          <div className="sm:col-span-2">
            <FormError message={m.error ? apiError(m.error).message : null} />
          </div>
          <Button
            type="submit"
            className="sm:col-span-2"
            disabled={m.isPending || (!!f.phone && !phone) || badLat || badLng || half}
          >
            {tc('save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
