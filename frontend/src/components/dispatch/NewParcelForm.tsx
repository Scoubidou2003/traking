'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, MapPin, MapPinned, Phone, Plus, User, Warehouse, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { IconInput } from '@/components/ui/password-input';
import { FormError } from '@/components/auth/AuthCard';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAgencies, useCountries } from '@/hooks/logistics/queries';
import { toE164 } from '@/lib/logistics/countries';
import { apiError } from '@/lib/logistics/format';
import type { DispatchCourier, GeocodedAddress } from '@/types/logistics';

type LatLng = [number, number];

export interface ParcelDraft {
  address: GeocodedAddress | null;
  at: LatLng | null;
  /** Departure agency; the first agency until another is picked. */
  originId?: string;
}

/** The departure chosen in the draft, or the default one (first agency). */
export const draftOriginId = (draft: ParcelDraft, agencies: { id: string }[] | undefined) =>
  draft.originId ?? agencies?.[0]?.id ?? '';

/**
 * Quick parcel creation for the dispatch board: departure agency, name, phone
 * and the arrival address picked from suggestions (or by clicking the map). The red pin can be dragged
 * to the exact door. Optionally given to a courier straight away.
 */
export function NewParcelForm({
  draft,
  onDraft,
  couriers,
  defaultCountry,
  near,
  onCreated,
  onCancel,
}: {
  draft: ParcelDraft;
  onDraft: (d: ParcelDraft, flyTo?: boolean) => void;
  couriers: DispatchCourier[];
  defaultCountry: string;
  near: LatLng | null;
  onCreated: (shipmentId: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('app.dispatch');
  const { find } = useCountries();
  const agencies = useAgencies();
  const originId = draftOriginId(draft, agencies.data);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [instructions, setInstructions] = useState('');
  const [courierId, setCourierId] = useState('');
  const [query, setQuery] = useState(draft.address?.label ?? '');
  const [suggestions, setSuggestions] = useState<GeocodedAddress[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastPicked = useRef(draft.address?.label ?? '');

  // A point chosen on the map fills the address field.
  useEffect(() => {
    if (draft.address && draft.address.label !== lastPicked.current) {
      lastPicked.current = draft.address.label;
      setQuery(draft.address.label);
    }
  }, [draft.address]);

  // Suggestions while typing (debounced).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 || q === lastPicked.current) return;
    const id = window.setTimeout(async () => {
      setSearching(true);
      try {
        setSuggestions(await logisticsApi.geoSearch(q, near ?? undefined));
        setOpen(true);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => window.clearTimeout(id);
  }, [query, near]);

  const pick = (a: GeocodedAddress) => {
    lastPicked.current = a.label;
    setQuery(a.label);
    setOpen(false);
    onDraft({ ...draft, address: a, at: [a.latitude, a.longitude] }, true);
  };

  const country = draft.address?.countryCode ?? defaultCountry;
  const e164 = phone ? toE164(phone, find(country)) : null;
  const ready = !!originId && name.trim().length >= 2 && draft.at && draft.address;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || !draft.at || !draft.address) return;
    if (phone && !e164) {
      setError(t('badPhone'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const a = draft.address;
      const s = await logisticsApi.createShipment({
        originAgencyId: originId,
        recipient: {
          name: name.trim(),
          phone: e164 ?? undefined,
          addressLine1: a.addressLine1,
          city: a.city,
          postalCode: a.postalCode ?? undefined,
          countryCode: country,
          instructions: instructions.trim() || undefined,
          latitude: draft.at[0],
          longitude: draft.at[1],
        },
      });
      if (courierId) await logisticsApi.dispatchAssign([s.id], courierId);
      onCreated(s.id);
    } catch (err) {
      setError(apiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border-2 border-brand/40 bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="font-semibold">{t('newParcel')}</p>
        <button
          type="button"
          onClick={onCancel}
          aria-label={t('cancel')}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <label className="block text-sm">
        <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Warehouse className="h-3.5 w-3.5" /> {t('departure')}
        </span>
        <select
          value={originId}
          onChange={e => onDraft({ ...draft, originId: e.target.value })}
          className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
          aria-label={t('departure')}
          required
        >
          {agencies.data?.length === 0 && <option value="">{t('noAgency')}</option>}
          {agencies.data?.map(a => (
            <option key={a.id} value={a.id}>
              {a.code} — {a.name} · {a.city}
            </option>
          ))}
        </select>
      </label>
      <p className="flex items-center gap-1.5 pt-1 text-xs font-medium text-muted-foreground">
        <MapPin className="h-3.5 w-3.5" /> {t('arrival')}
      </p>
      <IconInput
        icon={User}
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder={t('recipientName')}
        aria-label={t('recipientName')}
        autoFocus
        required
      />
      <IconInput
        icon={Phone}
        value={phone}
        onChange={e => setPhone(e.target.value)}
        placeholder={t('phoneOptional')}
        aria-label={t('phoneOptional')}
        type="tel"
        inputMode="tel"
        aria-invalid={!!phone && !e164}
      />
      <div className="relative">
        <IconInput
          icon={searching ? Loader2 : MapPin}
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            if (draft.address) onDraft({ ...draft, address: null });
          }}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          placeholder={t('addressPlaceholder')}
          aria-label={t('addressPlaceholder')}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
        />
        {open && suggestions.length > 0 && (
          <ul
            role="listbox"
            className="absolute z-[1100] mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-lg"
          >
            {suggestions.map(s => (
              <li key={`${s.latitude},${s.longitude},${s.label}`}>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => pick(s)}
                  className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left hover:bg-accent"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span>{s.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <MapPinned className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {draft.at ? t('pinHint') : t('clickMapHint')}
      </p>
      <Input
        value={instructions}
        onChange={e => setInstructions(e.target.value)}
        placeholder={t('instructionsOptional')}
        aria-label={t('instructionsOptional')}
        maxLength={500}
      />
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">{t('giveTo')}</span>
        <select
          value={courierId}
          onChange={e => setCourierId(e.target.value)}
          className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
        >
          <option value="">{t('later')}</option>
          {couriers.map(c => (
            <option key={c.id} value={c.id}>
              {c.displayName}
            </option>
          ))}
        </select>
      </label>
      <FormError message={error} />
      <Button type="submit" className="w-full" disabled={!ready || busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Plus />} {t('create')}
      </Button>
    </form>
  );
}
