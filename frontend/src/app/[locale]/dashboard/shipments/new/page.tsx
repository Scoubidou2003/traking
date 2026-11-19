'use client';

import { useEffect } from 'react';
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
import { toE164 } from '@/lib/logistics/countries';
import { CountrySelect } from '@/components/app/CountrySelect';
import { apiError } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';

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
  addressLine1: z.string().trim().min(3, 'required').max(200),
  addressLine2: z.string().max(200).optional(),
  city: z.string().trim().min(1, 'required').max(100),
  postalCode: z.string().max(20).optional(),
  countryCode: z.string().length(2),
  instructions: z.string().max(500).optional(),
  originAgencyId: z.string().optional(),
  destinationAgencyId: z.string().optional(),
  description: z.string().max(500).optional(),
  weightKg: optionalNumber,
  lengthCm: optionalNumber,
  widthCm: optionalNumber,
  heightCm: optionalNumber,
  deliveryInstructions: z.string().max(500).optional(),
  estimatedDeliveryAt: z.string().optional(),
  externalReference: z.string().max(80).optional(),
});

type Values = z.infer<typeof schema>;

const num = (v?: string) => (v ? Number(v.replace(',', '.')) : undefined);
const opt = (v?: string) => (v?.trim() ? v.trim() : undefined);

export default function NewShipmentPage() {
  const t = useTranslations('app.newShipment');
  const tv = useTranslations('app.validation');
  const { find } = useCountries();
  const router = useRouter();
  const org = useOrganization();
  const agencies = useAgencies();
  const customers = useCustomers('', 1);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { countryCode: '' },
  });
  const countryCode = form.watch('countryCode');
  useEffect(() => {
    if (org.data && !form.formState.isDirty) form.setValue('countryCode', org.data.countryCode);
  }, [org.data, form]);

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
    create.mutate(
      {
        customerId: opt(v.customerId),
        originAgencyId: opt(v.originAgencyId),
        destinationAgencyId: opt(v.destinationAgencyId),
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
          addressLine1: v.addressLine1.trim(),
          addressLine2: opt(v.addressLine2),
          city: v.city.trim(),
          postalCode: opt(v.postalCode),
          countryCode: v.countryCode,
          instructions: opt(v.instructions),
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
            <Field
              label={t('address')}
              htmlFor="addressLine1"
              error={e('addressLine1')}
              required
              className="sm:col-span-2"
            >
              <Input id="addressLine1" {...form.register('addressLine1')} />
            </Field>
            <Field label={t('address2')} htmlFor="addressLine2" className="sm:col-span-2">
              <Input id="addressLine2" {...form.register('addressLine2')} />
            </Field>
            <Field label={t('city')} htmlFor="city" error={e('city')} required>
              <Input id="city" {...form.register('city')} />
            </Field>
            <Field
              label={c?.usesPostalCode === false ? t('postalCodeOptional') : t('postalCode')}
              htmlFor="postalCode"
            >
              <Input id="postalCode" {...form.register('postalCode')} />
            </Field>
            <Field
              label={t('recipientInstructions')}
              htmlFor="instructions"
              className="sm:col-span-2"
            >
              <Textarea id="instructions" rows={2} {...form.register('instructions')} />
            </Field>
          </div>
        </section>

        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-4 font-medium">{t('routingSection')}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('customer')} htmlFor="customerId">
              <Select id="customerId" {...form.register('customerId')}>
                <option value="">{t('noCustomer')}</option>
                {customers.data?.data.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.companyName ? `${x.companyName} — ${x.name}` : x.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('originAgency')} htmlFor="originAgencyId">
              <Select id="originAgencyId" {...form.register('originAgencyId')}>
                <option value="">—</option>
                {agencies.data?.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.city}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('destinationAgency')} htmlFor="destinationAgencyId">
              <Select id="destinationAgencyId" {...form.register('destinationAgencyId')}>
                <option value="">—</option>
                {agencies.data?.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.city}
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
