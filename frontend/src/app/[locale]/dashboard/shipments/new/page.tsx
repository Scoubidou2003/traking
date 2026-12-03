'use client';

import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { PageHeader } from '@/components/app/states';
import { FormError } from '@/components/auth/AuthCard';
import {
  useAgencies,
  useCustomers,
  useInvalidatingMutation,
  useCountries,
  useOrganization,
} from '@/hooks/logistics/queries';
import { logisticsApi, type CreateShipmentInput } from '@/services/logistics/logisticsApi';
import { DEFAULT_COUNTRY, toE164 } from '@/lib/logistics/countries';
import { CountrySelect } from '@/components/app/CountrySelect';
import { apiError } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';
import { Home, Store } from 'lucide-react';
import { AddressSearch } from '@/components/shipments/AddressSearch';
import {
  addressLines,
  ShipmentRoute,
  type RoutePoint,
} from '@/components/shipments/ShipmentRoute';
import type { Agency, GeocodedAddress } from '@/types/logistics';
import { cn } from '@/lib/utils';

const optionalNumber = z
  .string()
  .optional()
  .refine(
    v => !v || (!Number.isNaN(Number(v.replace(',', '.'))) && Number(v.replace(',', '.')) > 0),
    'positive'
  );

const schema = z.object({
  customerId: z.string().optional(),
  name: z.string().trim().min(2, 'required').max(120),
  phone: z.string().optional(),
  email: z.string().email('email').optional().or(z.literal('')),
  // Required for a home delivery; for a collection point the point's address is used if empty.
  addressLine1: z.string().trim().max(200).optional(),
  addressLine2: z.string().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  postalCode: z.string().max(20).optional(),
  countryCode: z.string().length(2),
  instructions: z.string().max(500).optional(),
  arrival: z.enum(['HOME', 'RELAY']),
  originAgencyId: z.string().min(1, 'required'),
  destinationAgencyId: z.string().optional(),
  description: z.string().max(500).optional(),
  weightKg: optionalNumber,
  lengthCm: optionalNumber,
  widthCm: optionalNumber,
  heightCm: optionalNumber,
  deliveryInstructions: z.string().max(500).optional(),
  estimatedDeliveryAt: z.string().optional(),
  externalReference: z.string().max(80).optional(),
}).superRefine((v, ctx) => {
  if (v.arrival === 'RELAY') {
    if (!v.destinationAgencyId) {
      ctx.addIssue({ code: 'custom', path: ['destinationAgencyId'], message: 'required' });
    }
    return;
  }
  if (!v.addressLine1 || v.addressLine1.length < 3) {
    ctx.addIssue({ code: 'custom', path: ['addressLine1'], message: 'required' });
  }
  if (!v.city) ctx.addIssue({ code: 'custom', path: ['city'], message: 'required' });
});

type Values = z.infer<typeof schema>;

const num = (v?: string) => (v ? Number(v.replace(',', '.')) : undefined);
const opt = (v?: string) => (v?.trim() ? v.trim() : undefined);

const agencyPoint = (a: Agency, kind: string): RoutePoint => ({
  kind,
  title: `${a.name} (${a.code})`,
  lines: addressLines(a),
  latitude: a.latitude,
  longitude: a.longitude,
});

export default function NewShipmentPage() {
  const t = useTranslations('app.newShipment');
  const tv = useTranslations('app.validation');
  const { find } = useCountries();
  const router = useRouter();
  const org = useOrganization();
  const agencies = useAgencies();
  const customers = useCustomers('', 1);
  // Position of the home address, from the address search (or none: the
  // address is then located automatically once the parcel exists).
  const [homeAt, setHomeAt] = useState<[number, number] | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { countryCode: DEFAULT_COUNTRY, arrival: 'HOME', originAgencyId: '' },
  });
  const countryCode = form.watch('countryCode');
  const arrival = form.watch('arrival');
  const originId = form.watch('originAgencyId');
  const destinationId = form.watch('destinationAgencyId');
  const [name, line1, line2, city, postalCode] = form.watch([
    'name',
    'addressLine1',
    'addressLine2',
    'city',
    'postalCode',
  ]);
  useEffect(() => {
    if (org.data && !form.formState.isDirty) form.setValue('countryCode', org.data.countryCode);
  }, [org.data, form]);
  // The departure is decided up front: the first agency until someone picks another.
  useEffect(() => {
    const first = agencies.data?.[0];
    if (first && !form.getValues('originAgencyId')) form.setValue('originAgencyId', first.id);
  }, [agencies.data, form]);

  const byId = useMemo(
    () => new Map((agencies.data ?? []).map(a => [a.id, a])),
    [agencies.data]
  );
  const origin = originId ? byId.get(originId) : undefined;
  const relay = arrival === 'RELAY' && destinationId ? byId.get(destinationId) : undefined;

  const departurePoint = origin ? agencyPoint(origin, t('point.agency')) : null;
  const arrivalPoint: RoutePoint | null =
    arrival === 'RELAY'
      ? relay
        ? agencyPoint(relay, t('point.relay'))
        : null
      : line1?.trim() && city?.trim()
        ? {
            kind: t('point.home'),
            title: name?.trim() || t('point.recipient'),
            lines: addressLines({
              addressLine1: line1,
              addressLine2: line2,
              postalCode,
              city,
              countryCode,
            }),
            latitude: homeAt?.[0],
            longitude: homeAt?.[1],
          }
        : null;

  const pickAddress = (a: GeocodedAddress) => {
    const o = { shouldDirty: true, shouldValidate: form.formState.isSubmitted };
    form.setValue('addressLine1', a.addressLine1, o);
    form.setValue('city', a.city, o);
    form.setValue('postalCode', a.postalCode ?? '', o);
    if (a.countryCode && find(a.countryCode)) form.setValue('countryCode', a.countryCode, o);
    setHomeAt([a.latitude, a.longitude]);
  };
  // Typing the address by hand: the picked position no longer matches it.
  const manual = (field: 'addressLine1' | 'city' | 'postalCode') =>
    form.register(field, { onChange: () => setHomeAt(null) });

  // shadcn selects are controlled: they read and write the form value directly.
  const pick = (field: 'originAgencyId' | 'destinationAgencyId' | 'customerId') => ({
    value: form.watch(field) ?? '',
    onChange: (e: ChangeEvent<HTMLSelectElement>) =>
      form.setValue(field, e.target.value, {
        shouldDirty: true,
        shouldValidate: form.formState.isSubmitted,
      }),
  });

  const create = useInvalidatingMutation(
    (body: CreateShipmentInput) => logisticsApi.createShipment(body),
    [['shipments'], ['dashboard']]
  );

  const submit = (v: Values) => {
    // Plausibility depends on the country's calling code, served by the API.
    const phone = v.phone ? toE164(v.phone, find(v.countryCode)) : null;
    if (v.phone && !phone) {
      form.setError('phone', { message: 'phone' });
      return;
    }
    const atRelay = v.arrival === 'RELAY' ? byId.get(v.destinationAgencyId ?? '') : undefined;
    // A collection-point parcel needs no home address: the point's one is kept
    // on the recipient when none is given.
    const address =
      atRelay && !v.addressLine1?.trim()
        ? {
            addressLine1: atRelay.addressLine1 ?? atRelay.name,
            city: atRelay.city,
            postalCode: atRelay.postalCode ?? undefined,
            countryCode: atRelay.countryCode,
          }
        : {
            addressLine1: v.addressLine1!.trim(),
            addressLine2: opt(v.addressLine2),
            city: v.city!.trim(),
            postalCode: opt(v.postalCode),
            countryCode: v.countryCode,
            ...(homeAt && v.arrival === 'HOME'
              ? { latitude: homeAt[0], longitude: homeAt[1] }
              : {}),
          };
    create.mutate(
      {
        customerId: opt(v.customerId),
        originAgencyId: v.originAgencyId,
        destinationAgencyId: opt(v.destinationAgencyId),
        serviceLevel: v.arrival === 'RELAY' ? 'RELAY' : undefined,
        description: opt(v.description),
        weightGrams: v.weightKg ? Math.round(num(v.weightKg)! * 1000) : undefined,
        lengthCm: v.lengthCm ? Math.round(num(v.lengthCm)!) : undefined,
        widthCm: v.widthCm ? Math.round(num(v.widthCm)!) : undefined,
        heightCm: v.heightCm ? Math.round(num(v.heightCm)!) : undefined,
        deliveryInstructions: opt(v.deliveryInstructions),
        estimatedDeliveryAt: v.estimatedDeliveryAt
          ? new Date(v.estimatedDeliveryAt).toISOString()
          : undefined,
        externalReference: opt(v.externalReference),
        recipient: {
          name: v.name.trim(),
          phone: phone ?? undefined,
          email: opt(v.email),
          instructions: opt(v.instructions),
          ...address,
        },
      },
      {
        onSuccess: s => {
          toastService.success(t('created', { number: s.trackingNumber }));
          router.push(`/dashboard/shipments/${s.id}`);
        },
      }
    );
  };

  const e = (k: keyof Values) => {
    const m = form.formState.errors[k]?.message;
    return m ? tv(m) : undefined;
  };
  const c = find(countryCode);
  const noAgency = agencies.isSuccess && agencies.data.length === 0;
  const agencyOptions = agencies.data?.map(a => (
    <option key={a.id} value={a.id}>
      {a.code} — {a.name} · {a.city}
    </option>
  ));

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <form onSubmit={form.handleSubmit(submit)} className="space-y-6">
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-4 font-medium">{t('recipientSection')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('name')} htmlFor="name" error={e('name')} required>
              <Input id="name" autoComplete="off" {...form.register('name')} />
            </Field>
            <Field label={t('country')} htmlFor="countryCode" required>
              <CountrySelect
                id="countryCode"
                value={countryCode}
                showDial
                onChange={code => form.setValue('countryCode', code, { shouldDirty: true })}
              />
            </Field>
            <Field
              label={t('phone')}
              htmlFor="phone"
              error={e('phone')}
              hint={c ? t('phoneHint', { dial: c.dial }) : undefined}
            >
              <Input id="phone" type="tel" inputMode="tel" {...form.register('phone')} />
            </Field>
            <Field label={t('email')} htmlFor="email" error={e('email')} hint={t('emailHint')}>
              <Input id="email" type="email" {...form.register('email')} />
            </Field>
          </div>
        </section>

        <section className="rounded-lg border bg-card p-5">
          <h2 className="font-medium">{t('journeySection')}</h2>
          <p className="mb-4 text-sm text-muted-foreground">{t('journeyHint')}</p>
          {noAgency && (
            <p className="mb-4 rounded-md bg-warning/10 p-3 text-sm text-warning">
              {t('noAgency')}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('departure')}
              htmlFor="originAgencyId"
              error={e('originAgencyId')}
              required
            >
              <Select id="originAgencyId" {...pick('originAgencyId')}>
                <option value="">—</option>
                {agencyOptions}
              </Select>
            </Field>
            <div>
              <p className="mb-1.5 text-sm font-medium">
                {t('arrivalMode')} <span className="text-destructive">*</span>
              </p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup">
                {(
                  [
                    ['HOME', Home, t('arrivalHome')],
                    ['RELAY', Store, t('arrivalRelay')],
                  ] as const
                ).map(([value, Icon, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={arrival === value}
                    onClick={() =>
                      form.setValue('arrival', value, {
                        shouldDirty: true,
                        shouldValidate: form.formState.isSubmitted,
                      })
                    }
                    className={cn(
                      'flex h-10 items-center justify-center gap-2 rounded-md border text-sm transition-colors',
                      arrival === value
                        ? 'border-brand bg-brand/10 font-medium text-brand'
                        : 'hover:bg-muted'
                    )}
                  >
                    <Icon className="h-4 w-4" /> {label}
                  </button>
                ))}
              </div>
            </div>

            {arrival === 'RELAY' && (
              <Field
                label={t('relayPoint')}
                htmlFor="destinationAgencyId"
                error={e('destinationAgencyId')}
                required
                className="sm:col-span-2"
              >
                <Select id="destinationAgencyId" {...pick('destinationAgencyId')}>
                  <option value="">—</option>
                  {agencyOptions}
                </Select>
              </Field>
            )}

            {arrival === 'HOME' && (
              <Field
                label={t('addressSearch')}
                htmlFor="addressSearch"
                hint={t('addressSearchHint')}
                className="sm:col-span-2"
              >
                <AddressSearch
                  id="addressSearch"
                  placeholder={t('addressSearchPlaceholder')}
                  near={
                    origin?.latitude != null && origin.longitude != null
                      ? [origin.latitude, origin.longitude]
                      : undefined
                  }
                  onPick={pickAddress}
                />
              </Field>
            )}
            <Field
              label={arrival === 'RELAY' ? t('addressOptional') : t('address')}
              htmlFor="addressLine1"
              error={e('addressLine1')}
              required={arrival === 'HOME'}
              hint={arrival === 'RELAY' ? t('addressRelayHint') : undefined}
              className="sm:col-span-2"
            >
              <Input id="addressLine1" {...manual('addressLine1')} />
            </Field>
            <Field label={t('address2')} htmlFor="addressLine2" className="sm:col-span-2">
              <Input id="addressLine2" {...form.register('addressLine2')} />
            </Field>
            <Field label={t('city')} htmlFor="city" error={e('city')} required={arrival === 'HOME'}>
              <Input id="city" {...manual('city')} />
            </Field>
            <Field
              label={c?.usesPostalCode === false ? t('postalCodeOptional') : t('postalCode')}
              htmlFor="postalCode"
            >
              <Input id="postalCode" {...manual('postalCode')} />
            </Field>
            <Field
              label={t('recipientInstructions')}
              htmlFor="instructions"
              className="sm:col-span-2"
            >
              <Textarea id="instructions" rows={2} {...form.register('instructions')} />
            </Field>
            {arrival === 'HOME' && (
              <Field
                label={t('deliveryAgency')}
                htmlFor="destinationAgencyId"
                hint={t('deliveryAgencyHint')}
                className="sm:col-span-2"
              >
                <Select id="destinationAgencyId" {...pick('destinationAgencyId')}>
                  <option value="">—</option>
                  {agencyOptions}
                </Select>
              </Field>
            )}
          </div>

          <div className="mt-5">
            <ShipmentRoute
              departure={departurePoint}
              arrival={arrivalPoint}
              emptyDeparture={t('pickDeparture')}
              emptyArrival={arrival === 'RELAY' ? t('pickRelay') : t('pickAddress')}
              notLocatedHint={t('notLocated')}
            />
            <p className="mt-2 text-xs text-muted-foreground">{t('visibleToAll')}</p>
          </div>
        </section>

        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-4 font-medium">{t('routingSection')}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('customer')} htmlFor="customerId">
              <Select id="customerId" {...pick('customerId')}>
                <option value="">{t('noCustomer')}</option>
                {customers.data?.data.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.companyName ? `${x.companyName} — ${x.name}` : x.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('externalReference')} htmlFor="externalReference">
              <Input id="externalReference" {...form.register('externalReference')} />
            </Field>
            <Field label={t('eta')} htmlFor="estimatedDeliveryAt" hint={t('etaHint')}>
              <Input
                id="estimatedDeliveryAt"
                type="date"
                {...form.register('estimatedDeliveryAt')}
              />
            </Field>
          </div>
        </section>
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-4 font-medium">{t('parcelSection')}</h2>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label={t('weightKg')} htmlFor="weightKg" error={e('weightKg')}>
              <Input id="weightKg" inputMode="decimal" {...form.register('weightKg')} />
            </Field>
            <Field label={t('lengthCm')} htmlFor="lengthCm" error={e('lengthCm')}>
              <Input id="lengthCm" inputMode="numeric" {...form.register('lengthCm')} />
            </Field>
            <Field label={t('widthCm')} htmlFor="widthCm" error={e('widthCm')}>
              <Input id="widthCm" inputMode="numeric" {...form.register('widthCm')} />
            </Field>
            <Field label={t('heightCm')} htmlFor="heightCm" error={e('heightCm')}>
              <Input id="heightCm" inputMode="numeric" {...form.register('heightCm')} />
            </Field>
            <Field label={t('description')} htmlFor="description" className="sm:col-span-2">
              <Textarea id="description" rows={2} {...form.register('description')} />
            </Field>
            <Field
              label={t('deliveryInstructions')}
              htmlFor="deliveryInstructions"
              className="sm:col-span-2"
            >
              <Textarea
                id="deliveryInstructions"
                rows={2}
                {...form.register('deliveryInstructions')}
              />
            </Field>
          </div>
        </section>

        <FormError message={create.error ? apiError(create.error).message : null} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => router.back()}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? t('creating') : t('create')}
          </Button>
        </div>
      </form>
    </div>
  );
}
