import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BusinessRuleException } from '../../common/exceptions/custom-exceptions';
import { t } from '../../common/i18n/translate.util';
import { LoggerService } from '../../common/logging/logger.service';

export interface GeocodedAddress {
  label: string;
  addressLine1: string;
  postalCode: string | null;
  city: string;
  countryCode: string | null;
  latitude: number;
  longitude: number;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    housenumber?: string;
    street?: string;
    postcode?: string;
    city?: string;
    town?: string;
    village?: string;
    district?: string;
    county?: string;
    country?: string;
    countrycode?: string;
  };
}

const DEFAULT_GEOCODING_URL = 'https://photon.komoot.io';
const TIMEOUT_MS = 6_000;
const CACHE_TTL_MS = 30 * 60_000;
const CACHE_MAX = 500;

/**
 * Address search and reverse geocoding through a Photon server (OpenStreetMap
 * data). Only the typed address / a point is sent. Results are cached briefly
 * to respect the public server's fair-use policy; set GEOCODING_URL to a
 * self-hosted Photon for real volumes.
 */
@Injectable()
export class GeocodingService {
  private readonly cache = new Map<string, { at: number; value: GeocodedAddress[] }>();

  constructor(
    private readonly config: ConfigService,
    private readonly logger: LoggerService,
  ) {}

  search(q: string, lang: string, near?: { lat: number; lng: number }) {
    const params = new URLSearchParams({ q, limit: '6', lang: lang === 'en' ? 'en' : 'fr' });
    if (near) {
      params.set('lat', near.lat.toFixed(3));
      params.set('lon', near.lng.toFixed(3));
    }
    return this.fetchCached(`/api/?${params.toString()}`);
  }

  async reverse(lat: number, lng: number, lang: string) {
    const params = new URLSearchParams({
      lat: lat.toFixed(6),
      lon: lng.toFixed(6),
      lang: lang === 'en' ? 'en' : 'fr',
    });
    const [first] = await this.fetchCached(`/reverse?${params.toString()}`);
    return first ?? null;
  }

  private async fetchCached(path: string): Promise<GeocodedAddress[]> {
    const hit = this.cache.get(path);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
    const base = (this.config.get<string>('GEOCODING_URL') || DEFAULT_GEOCODING_URL).replace(
      /\/$/,
      '',
    );
    try {
      const res = await fetch(`${base}${path}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'User-Agent': 'HexaTrace/1.0 (delivery dispatch)' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { features?: PhotonFeature[] };
      const value = (body.features ?? []).map(toAddress).filter((a) => a.city);
      if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(path, { at: Date.now(), value });
      return value;
    } catch (err) {
      this.logger.warn(`Geocoding failed: ${(err as Error).message}`, 'GeocodingService');
      throw new BusinessRuleException(
        t('logistics.geo.unavailable', 'Address search is unavailable right now'),
        'GEOCODING_UNAVAILABLE',
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}

function toAddress(f: PhotonFeature): GeocodedAddress {
  const p = f.properties;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const addressLine1 = street || p.name || '';
  const city = p.city ?? p.town ?? p.village ?? p.district ?? p.county ?? '';
  const label = [
    p.name && p.name !== addressLine1 ? p.name : null,
    addressLine1,
    [p.postcode, city].filter(Boolean).join(' '),
    p.country,
  ]
    .filter(Boolean)
    .join(', ');
  return {
    label,
    addressLine1: addressLine1 || city,
    postalCode: p.postcode ?? null,
    city,
    countryCode: p.countrycode?.toUpperCase() ?? null,
    latitude: f.geometry.coordinates[1],
    longitude: f.geometry.coordinates[0],
  };
}
