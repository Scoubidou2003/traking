import { ValidationOptions, registerDecorator } from 'class-validator';
import { COUNTRY_ROWS } from './countries.data';

export interface CountryInfo {
  /** ISO 3166-1 alpha-2. */
  code: string;
  /** International calling code, without "+". */
  dial: string;
  /** Leading digit dropped when converting a national number (0 in FR, none in CM). */
  trunkPrefix: string | null;
  usesPostalCode: boolean;
  /** ISO 4217. */
  currency: string;
  /** IANA zone of the capital. */
  timezone: string;
}

export const COUNTRIES: readonly CountryInfo[] = COUNTRY_ROWS.map(
  ([code, dial, trunkPrefix, usesPostalCode, currency, timezone]) => ({
    code,
    dial,
    trunkPrefix,
    usesPostalCode,
    currency,
    timezone,
  }),
);

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));

export function findCountry(code: string): CountryInfo | undefined {
  return BY_CODE.get(code);
}

export function isCountryCode(value: unknown): value is string {
  return typeof value === 'string' && BY_CODE.has(value);
}

/** Validates an ISO 3166-1 alpha-2 code against the reference list. */
export function IsCountryCode(options?: ValidationOptions): PropertyDecorator {
  return (object, propertyName) =>
    registerDecorator({
      name: 'isCountryCode',
      target: object.constructor,
      propertyName: propertyName as string,
      options: {
        message: `${String(propertyName)} must be a supported ISO 3166-1 alpha-2 country code`,
        ...options,
      },
      validator: { validate: isCountryCode },
    });
}
