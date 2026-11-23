'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Home,
  Info,
  Mail,
  MapPin,
  Package,
  Printer,
  Timer,
  Zap,
} from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { Reveal } from '@/components/marketing/Motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Textarea } from '@/components/ui/form-controls';
import { CountrySelect } from '@/components/app/CountrySelect';
import { FormError } from '@/components/auth/AuthCard';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { countryName, toE164 } from '@/lib/logistics/countries';
import { useCountries, useVisitorCountry } from '@/hooks/logistics/queries';
import { apiError } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';
import {
  formatMoney,
  PARCEL_PRESETS,
  useBookingDraft,
  type BookingDraft,
} from '@/components/marketing/booking/useBookingDraft';
import type { EstimateOffer, MyShipment, Offer, ServiceLevel } from '@/types/logistics';

const SERVICE_ICON: Record<ServiceLevel, React.ComponentType<{ className?: string }>> = {
  EXPRESS: Zap,
  STANDARD: Timer,
  RELAY: MapPin,
};

function num(v: string) {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function SendContent() {
  const t = useTranslations('app.send');
  const params = useSearchParams();
  const initial = useMemo(() => {
    const out: Partial<BookingDraft> = {};
    if (params.get('from')) out.fromCountry = params.get('from')!;
    if (params.get('to')) out.toCountry = params.get('to')!;
    if (params.get('w')) out.weightKg = params.get('w')!;
    return out;
  }, [params]);
  const { draft, setDraft, clear, restored } = useBookingDraft(initial);
  // Countries left empty start from the visitor's own (never a fixed country).
  const visitor = useVisitorCountry();
  useEffect(() => {
    if (!restored || !visitor || (draft.fromCountry && draft.toCountry)) return;
    setDraft({
      ...draft,
      fromCountry: draft.fromCountry || visitor,
      toCountry: draft.toCountry || visitor,
    });
  }, [restored, visitor, draft, setDraft]);
  const [booked, setBooked] = useState<MyShipment | null>(null);

  const step = booked ? 3 : draft.offer ? 2 : 1;

  return (
    <PublicLayout>
      <section className="border-b bg-gradient-to-b from-card to-background">
        <div className="mx-auto max-w-5xl px-4 py-10">
          <h1 className="ht-rise text-3xl font-semibold tracking-tight sm:text-4xl">
            {t('title')}
          </h1>
          <p className="ht-rise mt-2 text-muted-foreground" style={{ animationDelay: '80ms' }}>
            {t('subtitle')}
          </p>
          <ol className="mt-8 grid grid-cols-3 gap-2 text-sm">
            {['stepParcel', 'stepDetails', 'stepDone'].map((key, i) => (
              <li key={key} className="flex items-center gap-2">
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold transition-all duration-500',
                    step > i + 1
                      ? 'border-brand bg-brand text-brand-foreground'
                      : step === i + 1
                        ? 'border-brand text-brand'
                        : 'border-border text-muted-foreground'
                  )}
                >
                  {step > i + 1 ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <span
                  className={cn(
                    'truncate',
                    step === i + 1 ? 'font-medium' : 'text-muted-foreground'
                  )}
                >
                  {t(key)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <div className="mx-auto max-w-5xl px-4 py-10">
        {step === 1 && <ParcelStep draft={draft} setDraft={setDraft} />}
        {step === 2 && (
          <DetailsStep
            draft={draft}
            onBack={() => setDraft({ ...draft, offer: null })}
            onBooked={s => {
              setBooked(s);
              clear();
            }}
          />
        )}
        {step === 3 && booked && <DoneStep shipment={booked} />}
      </div>
    </PublicLayout>
  );
}

function ParcelStep({
  draft,
  setDraft,
}: {
  draft: BookingDraft;
  setDraft: (d: BookingDraft) => void;
}) {
  const t = useTranslations('app.send');
  const locale = useLocale();
  const set = (patch: Partial<BookingDraft>) => setDraft({ ...draft, ...patch });
  const weight = num(draft.weightKg);
  const query = useQuery({
    queryKey: [
      'quote',
      draft.fromCountry,
      draft.toCountry,
      draft.weightKg,
      draft.lengthCm,
      draft.widthCm,
      draft.heightCm,
    ],
    queryFn: () =>
      logisticsApi.quote({
        fromCountry: draft.fromCountry,
        toCountry: draft.toCountry,
        weightKg: weight!,
        lengthCm: num(draft.lengthCm),
        widthCm: num(draft.widthCm),
        heightCm: num(draft.heightCm),
      }),
    enabled: !!weight && !!draft.fromCountry && !!draft.toCountry,
    meta: { silent: true },
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
      <Reveal className="space-y-5 rounded-2xl border bg-card p-6">
        <h2 className="font-semibold">{t('routeTitle')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('from')} htmlFor="from">
            <CountrySelect
              id="from"
              value={draft.fromCountry}
              onChange={v => set({ fromCountry: v })}
            />
          </Field>
          <Field label={t('to')} htmlFor="to">
            <CountrySelect id="to" value={draft.toCountry} onChange={v => set({ toCountry: v })} />
          </Field>
        </div>
        <h2 className="pt-2 font-semibold">{t('parcelTitle')}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PARCEL_PRESETS.map(p => {
            const active = draft.weightKg === p.weightKg && draft.lengthCm === p.l;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() =>
                  set({ weightKg: p.weightKg, lengthCm: p.l, widthCm: p.w, heightCm: p.h })
                }
                className={cn(
                  'ht-lift rounded-xl border p-3 text-left text-xs',
                  active ? 'border-brand bg-accent' : 'bg-background'
                )}
              >
                <Package
                  className={cn('mb-1 h-5 w-5', active ? 'text-brand' : 'text-muted-foreground')}
                />
                <span className="block font-medium">{t(`presets.${p.key}`)}</span>
                <span className="text-muted-foreground">≤ {p.weightKg} kg</span>
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-4 gap-2">
          <Field label={t('weight')} htmlFor="w">
            <Input
              id="w"
              inputMode="decimal"
              value={draft.weightKg}
              onChange={e => set({ weightKg: e.target.value })}
            />
          </Field>
          <Field label="L (cm)" htmlFor="l">
            <Input
              id="l"
              inputMode="numeric"
              value={draft.lengthCm}
              onChange={e => set({ lengthCm: e.target.value })}
            />
          </Field>
          <Field label="l (cm)" htmlFor="wd">
            <Input
              id="wd"
              inputMode="numeric"
              value={draft.widthCm}
              onChange={e => set({ widthCm: e.target.value })}
            />
          </Field>
          <Field label="h (cm)" htmlFor="h">
            <Input
              id="h"
              inputMode="numeric"
              value={draft.heightCm}
              onChange={e => set({ heightCm: e.target.value })}
            />
          </Field>
        </div>
        <p className="flex gap-2 text-xs text-muted-foreground">
          <Info className="h-4 w-4 shrink-0" /> {t('volumetricHint')}
        </p>
      </Reveal>

      <div className="space-y-3">
        <div className="flex items-end justify-between">
          <h2 className="font-semibold">{t('offersTitle')}</h2>
          {query.data && (
            <span className="text-xs text-muted-foreground">
              {t('chargeable', { kg: query.data.chargeableKg })}
            </span>
          )}
        </div>
        {!weight && (
          <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
            {t('enterWeight')}
          </p>
        )}
        {query.isFetching && !query.data && (
          <div className="space-y-3">
            {[0, 1, 2].map(i => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />
            ))}
          </div>
        )}
        {query.isError && <FormError message={apiError(query.error).message} />}
        {query.data?.offers.length === 0 && query.data.estimates.length === 0 && (
          <div className="rounded-2xl border bg-card p-6 text-sm">
            <p className="font-medium">{t('noOffers')}</p>
            <p className="mt-1 text-muted-foreground">{t('noOffersHint')}</p>
          </div>
        )}
        {query.data && query.data.estimates.length > 0 && (
          <>
            <div className="rounded-2xl border bg-card p-4 text-sm">
              <p className="font-medium">{t('estimateTitle')}</p>
              <p className="mt-1 text-muted-foreground">
                {query.data.distanceKm != null
                  ? t('estimateHint', { km: query.data.distanceKm.toLocaleString(locale) })
                  : t('estimateHintNoDistance')}
              </p>
            </div>
            {query.data.estimates.map((e, i) => (
              <EstimateCard key={e.service} estimate={e} index={i} />
            ))}
            <Button asChild variant="outline" className="w-full">
              <Link href="/aide#contact">
                <Mail className="h-4 w-4" /> {t('estimateContact')}
              </Link>
            </Button>
          </>
        )}
        {query.data?.offers.map((o, i) => (
          <OfferCard
            key={`${o.carrierId}-${o.service}`}
            offer={o}
            index={i}
            onPick={() => setDraft({ ...draft, offer: o })}
          />
        ))}
        {query.data && query.data.offers.length > 0 && (
          <p className="text-xs text-muted-foreground">{t('priceDisclaimer')}</p>
        )}
      </div>
    </div>
  );
}

/** Platform's indicative price: same look as an offer, but nothing to pick. */
function EstimateCard({ estimate, index }: { estimate: EstimateOffer; index: number }) {
  const t = useTranslations('app.send');
  const locale = useLocale();
  const Icon = SERVICE_ICON[estimate.service];
  return (
    <Reveal delay={index * 70}>
      <div className="flex w-full items-center gap-4 rounded-2xl border border-dashed bg-card p-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <Icon className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{t(`service.${estimate.service}`)}</span>
            <span className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
              {t('estimateBadge')}
            </span>
          </span>
          <span className="block text-sm text-muted-foreground">
            {t('days', { days: estimate.estimatedDays })}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t(`serviceHint.${estimate.service}`)}
          </span>
        </span>
        <span className="text-right">
          <span className="block text-xs text-muted-foreground">{t('estimateFrom')}</span>
          <span className="block text-xl font-semibold">
            {formatMoney(estimate.price, estimate.currency, locale)}
          </span>
        </span>
      </div>
    </Reveal>
  );
}

function OfferCard({ offer, index, onPick }: { offer: Offer; index: number; onPick: () => void }) {
  const t = useTranslations('app.send');
  const locale = useLocale();
  const Icon = SERVICE_ICON[offer.service];
  return (
    <Reveal delay={index * 70}>
      <button
        onClick={onPick}
        className={cn(
          'ht-lift group flex w-full items-center gap-4 rounded-2xl border bg-card p-4 text-left',
          index === 0 && 'border-brand/50 ring-1 ring-brand/20'
        )}
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <Icon className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{t(`service.${offer.service}`)}</span>
            {index === 0 && (
              <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold uppercase text-brand-foreground">
                {t('cheapest')}
              </span>
            )}
          </span>
          <span className="block text-sm text-muted-foreground">
            {offer.carrierName} · {t('days', { days: offer.estimatedDays })}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t(`serviceHint.${offer.service}`)}
          </span>
        </span>
        <span className="text-right">
          <span className="block text-xl font-semibold">
            {formatMoney(offer.price, offer.currency, locale)}
          </span>
          <span className="inline-flex items-center gap-1 text-sm font-medium text-brand">
            {t('choose')}{' '}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </span>
        </span>
      </button>
    </Reveal>
  );
}

function DetailsStep({
  draft,
  onBack,
  onBooked,
}: {
  draft: BookingDraft;
  onBack: () => void;
  onBooked: (s: MyShipment) => void;
}) {
  const t = useTranslations('app.send');
  const locale = useLocale();
  const { find: findCountry } = useCountries();
  const { user, isAuthReady } = useAuthStore();
  const offer = draft.offer!;
  const isRelay = offer.service === 'RELAY';
  const [handover, setHandover] = useState<'DROPOFF' | 'PICKUP'>('DROPOFF');
  const [dropoffAgencyId, setDropoff] = useState('');
  const [relayAgencyId, setRelay] = useState('');
  const [r, setR] = useState({
    name: '',
    phone: '',
    email: '',
    addressLine1: '',
    city: '',
    postalCode: '',
    instructions: '',
  });
  const [p, setP] = useState({
    addressLine1: '',
    city: '',
    postalCode: '',
    phone: '',
    instructions: '',
  });
  const [description, setDescription] = useState(draft.description);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const origin = useQuery({
    queryKey: ['points', offer.carrierId, draft.fromCountry],
    queryFn: () => logisticsApi.points({ carrierId: offer.carrierId, country: draft.fromCountry }),
    enabled: can(user, Perm.CUSTOMER_SELF),
    meta: { silent: true },
  });
  const destination = useQuery({
    queryKey: ['points', offer.carrierId, draft.toCountry],
    queryFn: () => logisticsApi.points({ carrierId: offer.carrierId, country: draft.toCountry }),
    enabled: isRelay && can(user, Perm.CUSTOMER_SELF),
    meta: { silent: true },
  });

  const recipientPhone = r.phone ? toE164(r.phone, findCountry(draft.toCountry)) : null;
  const pickupPhone = p.phone ? toE164(p.phone, findCountry(draft.fromCountry)) : null;
  const ready =
    r.name.trim() &&
    r.addressLine1.trim() &&
    r.city.trim() &&
    (!r.phone || recipientPhone) &&
    (handover === 'DROPOFF'
      ? !!dropoffAgencyId
      : p.addressLine1.trim() && p.city.trim() && pickupPhone) &&
    (!isRelay || relayAgencyId);

  if (!isAuthReady) return <div className="h-40 animate-pulse rounded-2xl bg-muted" />;

  if (!user || !can(user, Perm.CUSTOMER_SELF)) {
    return (
      <Reveal className="mx-auto max-w-xl space-y-5 rounded-2xl border bg-card p-8 text-center">
        <Summary offer={offer} draft={draft} />
        <h2 className="text-xl font-semibold">{user ? t('customerOnly') : t('accountNeeded')}</h2>
        <p className="text-sm text-muted-foreground">
          {user ? t('customerOnlyHint') : t('accountNeededHint')}
        </p>
        {!user && (
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/register?next=/envoyer">{t('createAccount')}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login?next=/envoyer">{t('signIn')}</Link>
            </Button>
          </div>
        )}
        <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground">
          ← {t('changeOffer')}
        </button>
      </Reveal>
    );
  }

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const shipment = await logisticsApi.book({
        carrierId: offer.carrierId,
        service: offer.service,
        fromCountry: draft.fromCountry,
        parcel: {
          weightKg: num(draft.weightKg)!,
          lengthCm: num(draft.lengthCm),
          widthCm: num(draft.widthCm),
          heightCm: num(draft.heightCm),
          description: description.trim() || undefined,
        },
        recipient: {
          name: r.name.trim(),
          phone: recipientPhone ?? undefined,
          email: r.email.trim() || undefined,
          addressLine1: r.addressLine1.trim(),
          city: r.city.trim(),
          postalCode: r.postalCode.trim() || undefined,
          countryCode: draft.toCountry,
          instructions: r.instructions.trim() || undefined,
        },
        ...(handover === 'DROPOFF'
          ? { dropoffAgencyId }
          : {
              pickup: {
                addressLine1: p.addressLine1.trim(),
                city: p.city.trim(),
                postalCode: p.postalCode.trim() || undefined,
                countryCode: draft.fromCountry,
                phone: pickupPhone!,
                instructions: p.instructions.trim() || undefined,
              },
            }),
        ...(isRelay && { relayAgencyId }),
      });
      onBooked(shipment);
    } catch (err) {
      setError(apiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <form
        className="space-y-6"
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> {t('changeOffer')}
        </button>

        <Reveal className="space-y-4 rounded-2xl border bg-card p-6">
          <h2 className="font-semibold">{t('handoverTitle')}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['DROPOFF', 'PICKUP'] as const).map(h => (
              <button
                key={h}
                type="button"
                onClick={() => setHandover(h)}
                className={cn(
                  'ht-lift flex items-start gap-3 rounded-xl border p-4 text-left',
                  handover === h ? 'border-brand bg-accent' : 'bg-background'
                )}
              >
                {h === 'DROPOFF' ? (
                  <MapPin className="mt-0.5 h-5 w-5 text-brand" />
                ) : (
                  <Home className="mt-0.5 h-5 w-5 text-brand" />
                )}
                <span>
                  <span className="block text-sm font-medium">{t(`handover.${h}`)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t(`handover.${h}Hint`)}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {handover === 'DROPOFF' ? (
            <PointPicker
              points={origin.data ?? []}
              value={dropoffAgencyId}
              onChange={setDropoff}
              loading={origin.isLoading}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('address')} htmlFor="pa" required className="sm:col-span-2">
                <Input
                  id="pa"
                  value={p.addressLine1}
                  onChange={e => setP({ ...p, addressLine1: e.target.value })}
                />
              </Field>
              <Field label={t('city')} htmlFor="pc" required>
                <Input
                  id="pc"
                  value={p.city}
                  onChange={e => setP({ ...p, city: e.target.value })}
                />
              </Field>
              <Field
                label={
                  findCountry(draft.fromCountry)?.usesPostalCode !== false
                    ? t('postalCode')
                    : t('postalCodeOptional')
                }
                htmlFor="pp"
              >
                <Input
                  id="pp"
                  value={p.postalCode}
                  onChange={e => setP({ ...p, postalCode: e.target.value })}
                />
              </Field>
              <Field
                label={t('pickupPhone')}
                htmlFor="pph"
                required
                error={p.phone && !pickupPhone ? t('invalidPhone') : undefined}
                className="sm:col-span-2"
              >
                <Input
                  id="pph"
                  type="tel"
                  value={p.phone}
                  onChange={e => setP({ ...p, phone: e.target.value })}
                />
              </Field>
            </div>
          )}
        </Reveal>

        <Reveal className="space-y-4 rounded-2xl border bg-card p-6">
          <h2 className="font-semibold">{t('recipientTitle')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('name')} htmlFor="rn" required>
              <Input id="rn" value={r.name} onChange={e => setR({ ...r, name: e.target.value })} />
            </Field>
            <Field
              label={t('phone')}
              htmlFor="rp"
              hint={t('phoneHint')}
              error={r.phone && !recipientPhone ? t('invalidPhone') : undefined}
            >
              <Input
                id="rp"
                type="tel"
                value={r.phone}
                onChange={e => setR({ ...r, phone: e.target.value })}
              />
            </Field>
            <Field label={t('email')} htmlFor="re" hint={t('emailHint')} className="sm:col-span-2">
              <Input
                id="re"
                type="email"
                value={r.email}
                onChange={e => setR({ ...r, email: e.target.value })}
              />
            </Field>
            <Field label={t('address')} htmlFor="ra" required className="sm:col-span-2">
              <Input
                id="ra"
                value={r.addressLine1}
                onChange={e => setR({ ...r, addressLine1: e.target.value })}
              />
            </Field>
            <Field label={t('city')} htmlFor="rc" required>
              <Input id="rc" value={r.city} onChange={e => setR({ ...r, city: e.target.value })} />
            </Field>
            <Field
              label={
                findCountry(draft.toCountry)?.usesPostalCode !== false
                  ? t('postalCode')
                  : t('postalCodeOptional')
              }
              htmlFor="rpc"
            >
              <Input
                id="rpc"
                value={r.postalCode}
                onChange={e => setR({ ...r, postalCode: e.target.value })}
              />
            </Field>
            <Field label={t('accessNotes')} htmlFor="ri" className="sm:col-span-2">
              <Textarea
                id="ri"
                rows={2}
                value={r.instructions}
                onChange={e => setR({ ...r, instructions: e.target.value })}
              />
            </Field>
          </div>
          {isRelay && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium">{t('relayPoint')}</p>
              <PointPicker
                points={destination.data ?? []}
                value={relayAgencyId}
                onChange={setRelay}
                loading={destination.isLoading}
              />
            </div>
          )}
        </Reveal>

        <Reveal className="space-y-3 rounded-2xl border bg-card p-6">
          <Field label={t('contents')} htmlFor="desc" hint={t('contentsHint')}>
            <Input
              id="desc"
              value={description}
              onChange={e => setDescription(e.target.value)}
              maxLength={300}
            />
          </Field>
        </Reveal>

        <FormError message={error} />
        <Button type="submit" size="lg" className="h-14 w-full text-base" disabled={!ready || busy}>
          {busy
            ? t('booking')
            : t('confirmBooking', { price: formatMoney(offer.price, offer.currency, locale) })}
        </Button>
        <p className="text-center text-xs text-muted-foreground">{t('paymentNote')}</p>
      </form>
      <div className="lg:sticky lg:top-24 lg:self-start">
        <Summary offer={offer} draft={draft} />
      </div>
    </div>
  );
}

function PointPicker({
  points,
  value,
  onChange,
  loading,
}: {
  points: {
    id: string;
    name: string;
    city: string;
    addressLine1: string | null;
    postalCode: string | null;
  }[];
  value: string;
  onChange: (id: string) => void;
  loading: boolean;
}) {
  const t = useTranslations('app.send');
  if (loading) return <div className="h-20 animate-pulse rounded-xl bg-muted" />;
  if (points.length === 0) return <p className="text-sm text-muted-foreground">{t('noPoints')}</p>;
  return (
    <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
      {points.map(pt => (
        <button
          key={pt.id}
          type="button"
          onClick={() => onChange(pt.id)}
          className={cn(
            'rounded-xl border p-3 text-left text-sm transition-all',
            value === pt.id ? 'border-brand bg-accent' : 'bg-background hover:border-brand/40'
          )}
        >
          <span className="flex items-center justify-between gap-2 font-medium">
            {pt.name}
            {value === pt.id && <CheckCircle2 className="h-4 w-4 text-brand" />}
          </span>
          <span className="block text-xs text-muted-foreground">
            {[pt.addressLine1, pt.postalCode, pt.city].filter(Boolean).join(', ')}
          </span>
        </button>
      ))}
    </div>
  );
}

function Summary({ offer, draft }: { offer: Offer; draft: BookingDraft }) {
  const t = useTranslations('app.send');
  const locale = useLocale();
  const Icon = SERVICE_ICON[offer.service];
  return (
    <div className="space-y-3 rounded-2xl border bg-card p-5 text-left text-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t('summary')}
      </p>
      <p className="flex items-center gap-2 text-base font-semibold">
        <Icon className="h-5 w-5 text-brand" /> {t(`service.${offer.service}`)} ·{' '}
        {offer.carrierName}
      </p>
      <dl className="grid grid-cols-2 gap-y-1">
        <dt className="text-muted-foreground">{t('route')}</dt>
        <dd className="text-right">
          {countryName(draft.fromCountry, locale)} → {countryName(draft.toCountry, locale)}
        </dd>
        <dt className="text-muted-foreground">{t('weight')}</dt>
        <dd className="text-right">{t('chargeable', { kg: offer.chargeableKg })}</dd>
        <dt className="text-muted-foreground">{t('delay')}</dt>
        <dd className="text-right">{t('days', { days: offer.estimatedDays })}</dd>
      </dl>
      <div className="flex items-end justify-between border-t pt-3">
        <span className="text-muted-foreground">{t('total')}</span>
        <span className="text-2xl font-semibold">
          {formatMoney(offer.price, offer.currency, locale)}
        </span>
      </div>
    </div>
  );
}

function DoneStep({ shipment }: { shipment: MyShipment }) {
  const t = useTranslations('app.send');
  return (
    <Reveal className="mx-auto max-w-xl space-y-5 rounded-2xl border bg-card p-8 text-center">
      <span className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-success">
        <CheckCircle2 className="h-9 w-9" />
      </span>
      <h2 className="text-2xl font-semibold">{t('doneTitle')}</h2>
      <p className="text-muted-foreground">{t('doneBody', { carrier: shipment.tenant.name })}</p>
      <p className="font-code rounded-xl bg-muted p-4 text-xl font-semibold">
        {shipment.trackingNumber}
      </p>
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Mail className="h-4 w-4" /> {shipment.pickupRequested ? t('donePickup') : t('doneDropoff')}
      </p>
      <div className="flex flex-col justify-center gap-2 sm:flex-row">
        <Button asChild size="lg">
          <Link href={`/compte/envois/${shipment.id}`}>
            <Printer /> {t('printLabel')}
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/compte">{t('myShipments')}</Link>
        </Button>
      </div>
    </Reveal>
  );
}

export default function SendPage() {
  return (
    <Suspense>
      <SendContent />
    </Suspense>
  );
}
