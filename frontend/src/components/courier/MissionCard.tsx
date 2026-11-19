'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Navigation, Phone } from 'lucide-react';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { navigationUrl } from '@/lib/logistics/format';
import type { Mission } from '@/types/logistics';

export function MissionCard({ mission }: { mission: Mission }) {
  const t = useTranslations('app.courier');
  const r = mission.recipient;
  return (
    <div className="rounded-xl border bg-card">
      <Link href={`/courier/missions/${mission.id}`} className="block p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-3">
            {mission.sequence !== null && (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {mission.sequence}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold">{r.name}</p>
              <p className="text-sm text-muted-foreground">
                {r.addressLine1}
                {r.addressLine2 && `, ${r.addressLine2}`}
              </p>
              <p className="text-sm text-muted-foreground">
                {[r.postalCode, r.city].filter(Boolean).join(' ')}
              </p>
            </div>
          </div>
          <ShipmentStatusBadge status={mission.status} />
        </div>
        <p className="mt-2 font-code text-xs text-muted-foreground">{mission.trackingNumber}</p>
        {(mission.deliveryInstructions || r.instructions) && (
          <p className="mt-2 rounded-md bg-muted p-2 text-sm">
            {mission.deliveryInstructions ?? r.instructions}
          </p>
        )}
        {mission.failedAttempts > 0 && (
          <p className="mt-2 text-xs text-warning">
            {t('previousAttempts', { count: mission.failedAttempts })}
          </p>
        )}
      </Link>
      <div className="grid grid-cols-2 border-t text-sm font-medium">
        <a
          href={navigationUrl(r)}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-12 items-center justify-center gap-2 border-r text-brand"
        >
          <Navigation className="h-4 w-4" /> {t('navigate')}
        </a>
        {r.phone ? (
          <a
            href={`tel:${r.phone}`}
            className="flex min-h-12 items-center justify-center gap-2 text-brand"
          >
            <Phone className="h-4 w-4" /> {t('call')}
          </a>
        ) : (
          <span className="flex min-h-12 items-center justify-center text-muted-foreground">
            {t('noPhone')}
          </span>
        )}
      </div>
    </div>
  );
}
