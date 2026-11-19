'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { LogoMark } from '@/components/brand/Logo';
import { useOrganization, useShipment } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { formatDate } from '@/lib/logistics/format';

/**
 * Printable 100 × 150 mm label. The QR encodes only the public tracking URL;
 * the address printed is the one the courier needs on the parcel anyway.
 * "Print → Save as PDF" in the browser produces the PDF.
 */
export default function LabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('app.label');
  const locale = useLocale();
  const org = useOrganization();
  const shipment = useShipment(id);
  const qr = useQuery({
    queryKey: ['qr', id],
    queryFn: () => logisticsApi.shipmentQr(id),
    meta: { silent: true },
  });

  if (shipment.isLoading || qr.isLoading) return <LoadingRows rows={4} />;
  if (shipment.isError || !shipment.data) return <ErrorState error={shipment.error} />;
  if (qr.isError || !qr.data) return <ErrorState error={qr.error} onRetry={() => qr.refetch()} />;
  const s = shipment.data;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href={`/dashboard/shipments/${id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> {t('back')}
        </Link>
        <Button onClick={() => window.print()}>
          <Printer /> {t('print')}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>

      <div className="print-area flex justify-center">
        <div
          className="flex flex-col border-2 border-black bg-white p-4 text-black"
          style={{ width: '100mm', minHeight: '150mm' }}
        >
          <div className="flex items-center justify-between border-b-2 border-black pb-2">
            <div className="flex items-center gap-2">
              <LogoMark className="h-7 w-7" />
              <span className="text-sm font-bold">{org.data?.name}</span>
            </div>
            <span className="text-xs">{formatDate(s.createdAt, locale)}</span>
          </div>
          <div className="flex items-center gap-3 border-b-2 border-black py-3">
            <div
              className="h-32 w-32 shrink-0 [&>svg]:h-full [&>svg]:w-full"
              // The SVG comes from our API (qrcode library output), not user input.
              dangerouslySetInnerHTML={{ __html: qr.data }}
            />
            <div className="min-w-0">
              <p className="text-[10px] uppercase">{t('tracking')}</p>
              <p className="font-code break-all text-base font-bold leading-tight">
                {s.trackingNumber}
              </p>
              {s.destinationAgency && (
                <p className="mt-2 text-2xl font-black tracking-wider">
                  {s.destinationAgency.code}
                </p>
              )}
            </div>
          </div>
          <div className="flex-1 py-3 text-sm leading-snug">
            <p className="text-[10px] uppercase">{t('to')}</p>
            <p className="text-base font-bold">{s.recipient.name}</p>
            <p>{s.recipient.addressLine1}</p>
            {s.recipient.addressLine2 && <p>{s.recipient.addressLine2}</p>}
            <p className="font-semibold">
              {[s.recipient.postalCode, s.recipient.city].filter(Boolean).join(' ')} —{' '}
              {s.recipient.countryCode}
            </p>
            {s.deliveryInstructions && (
              <p className="mt-2 text-xs italic">{s.deliveryInstructions}</p>
            )}
          </div>
          <div className="flex justify-between border-t-2 border-black pt-2 text-xs">
            <span>{s.weightGrams ? `${(s.weightGrams / 1000).toFixed(2)} kg` : ''}</span>
            <span>{s.externalReference ?? ''}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
