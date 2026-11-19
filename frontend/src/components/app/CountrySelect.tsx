'use client';

import { useTranslations } from 'next-intl';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCountries } from '@/hooks/logistics/queries';
import { countryFlag, type CountryInfo } from '@/lib/logistics/countries';

/**
 * shadcn Select listing every country served by `GET /countries`, with its
 * flag. Type the first letters of a name to jump to it.
 */
export function CountrySelect({
  value,
  onChange,
  id,
  className,
  allowAll,
  allLabel,
  showDial,
  exclude,
  placeholder,
  'aria-label': ariaLabel,
}: {
  value: string;
  onChange: (code: string, country: CountryInfo | undefined) => void;
  id?: string;
  className?: string;
  /** Adds an "all countries" entry (value ''). */
  allowAll?: boolean;
  allLabel?: string;
  /** Shows the calling code next to the name (phone forms). */
  showDial?: boolean;
  /** Codes to leave out (e.g. countries already picked). */
  exclude?: string[];
  placeholder?: string;
  'aria-label'?: string;
}) {
  const t = useTranslations('app.common');
  const { countries, find, isLoading } = useCountries();
  const ALL = '__all__';
  const options = exclude?.length ? countries.filter(c => !exclude.includes(c.code)) : countries;
  return (
    <Select
      value={value || (allowAll ? ALL : '')}
      onValueChange={v => onChange(v === ALL ? '' : v, find(v))}
      disabled={isLoading}
    >
      <SelectTrigger id={id} className={className} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder ?? t('chooseCountry')} />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {allowAll && <SelectItem value={ALL}>{allLabel}</SelectItem>}
        {options.map(c => (
          <SelectItem key={c.code} value={c.code} textValue={c.name}>
            <span aria-hidden="true">{countryFlag(c.code)}</span> {c.name}
            {showDial && <span className="text-muted-foreground"> (+{c.dial})</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
