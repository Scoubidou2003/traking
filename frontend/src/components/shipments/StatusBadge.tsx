'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { SHIPMENT_TONE, TOUR_TONE } from '@/lib/logistics/format';
import type { ShipmentStatus, TourStatus } from '@/types/logistics';

export function ShipmentStatusBadge({ status }: { status: ShipmentStatus }) {
  const t = useTranslations('app.status');
  return (
    <Badge tone={SHIPMENT_TONE[status]} dot>
      {t(status)}
    </Badge>
  );
}

export function TourStatusBadge({ status }: { status: TourStatus }) {
  const t = useTranslations('app.tourStatus');
  return (
    <Badge tone={TOUR_TONE[status]} dot>
      {t(status)}
    </Badge>
  );
}
