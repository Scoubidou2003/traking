'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { IconInput } from '@/components/ui/password-input';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import type { GeocodedAddress } from '@/types/logistics';

/**
 * Address field with suggestions from the geocoder: picking one gives the
 * address and its position on the map.
 */
export function AddressSearch({
  id,
  placeholder,
  near,
  onPick,
}: {
  id?: string;
  placeholder: string;
  near?: [number, number];
  onPick: (a: GeocodedAddress) => void;
}) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<GeocodedAddress[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const picked = useRef('');
  const nearLat = near?.[0];
  const nearLng = near?.[1];

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 || q === picked.current) return;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const at: [number, number] | undefined =
          nearLat != null && nearLng != null ? [nearLat, nearLng] : undefined;
        setSuggestions(await logisticsApi.geoSearch(q, at));
        setOpen(true);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, nearLat, nearLng]);

  const pick = (a: GeocodedAddress) => {
    picked.current = a.label;
    setQuery(a.label);
    setOpen(false);
    onPick(a);
  };

  return (
    <div className="relative">
      <IconInput
        id={id}
        icon={searching ? Loader2 : MapPin}
        value={query}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        aria-label={placeholder}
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
  );
}
