'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, ExternalLink, FileSignature, ImageIcon, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { ShipmentTimeline } from '@/components/shipments/ShipmentTimeline';
import { ShipmentActionDialog } from '@/components/shipments/ShipmentActions';
import { useOrganization, useProofs, useShipment } from '@/hooks/logistics/queries';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { formatDate, formatDateTime } from '@/lib/logistics/format';
import { formatMoney } from '@/components/marketing/booking/useBookingDraft';
import { addressLines, ShipmentRoute, type RoutePoint } from '@/components/shipments/ShipmentRoute';
import type { AgencyPlace, ShipmentDetail } from '@/types/logistics';

type ActionKind = 'transition' | 'assign' | 'unassign' | 'cancel' | 'correct' | 'edit';
const TERMINAL = ['DELIVERED', 'RETURNED_TO_SENDER', 'CANCELLED'];

export default function ShipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('app.shipmentDetail');
  const to = useTranslations('app.outcome');
  const ts2 = useTranslations('app.send.service');
  const locale = useLocale();
  const { user } = useAuthStore();
  const org = useOrganization();
  const shipment = useShipment(id);
  const [action, setAction] = useState<ActionKind | null>(null);
  const [showProofs, setShowProofs] = useState(false);
  const proofs = useProofs(id, showProofs);
  const tz = org.data?.timezone;

  if (shipment.isLoading) return <LoadingRows rows={6} />;
  if (shipment.isError || !shipment.data)
    return <ErrorState error={shipment.error} onRetry={() => shipment.refetch()} />;
  const s = shipment.data;
  const closed = TERMINAL.includes(s.status);

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/shipments"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t('back')}
      </Link>

      <div className="flex flex-col gap-4 rounded-lg border bg-card p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-code text-xl font-semibold">{s.trackingNumber}</h1>
            <ShipmentStatusBadge status={s.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {t('createdOn', { date: formatDateTime(s.createdAt, locale, tz) })}
            {s.externalReference && ` · ${t('ref')} ${s.externalReference}`}
            {s.failedAttempts > 0 && ` · ${t('attempts', { count: s.failedAttempts })}`}
          </p>
          {s.cancelReason && <p className="text-sm text-destructive">{s.cancelReason}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/shipments/${s.id}/label`}>
              <Printer /> {t('label')}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/track/${s.trackingNumber}`} target="_blank" rel="noreferrer">
              <ExternalLink /> {t('publicPage')}
            </a>
          </Button>
          {!closed && can(user, Perm.SHIPMENTS_UPDATE) && (
            <Button variant="outline" size="sm" onClick={() => setAction('edit')}>
              {t('edit')}
            </Button>
          )}
          {!closed && can(user, Perm.SHIPMENTS_ASSIGN) && s.status !== 'OUT_FOR_DELIVERY' && (
            <Button variant="outline" size="sm" onClick={() => setAction('assign')}>
              {s.assignedCourier ? t('reassign') : t('assign')}
            </Button>
          )}
          {!closed && can(user, Perm.SHIPMENTS_ASSIGN) && s.assignedCourier && (
            <Button variant="outline" size="sm" onClick={() => setAction('unassign')}>
              {t('unassign')}
            </Button>
          )}
          {!closed && can(user, Perm.SHIPMENTS_TRANSITION) && s.availableTransitions.length > 0 && (
            <Button size="sm" onClick={() => setAction('transition')}>
              {t('changeStatus')}
            </Button>
          )}
          {!closed && can(user, Perm.SHIPMENTS_CANCEL) && s.status !== 'OUT_FOR_DELIVERY' && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={() => setAction('cancel')}
            >
              {t('cancelShipment')}
            </Button>
          )}
          {can(user, Perm.SHIPMENTS_CORRECT) && (
            <Button variant="ghost" size="sm" onClick={() => setAction('correct')}>
              {t('correct')}
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t('journey')}</CardTitle>
        </CardHeader>
        <CardContent>
          <JourneyCard shipment={s} notLocated={t('notLocated')} hidden={t('recipientHidden')} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('recipient')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p className="font-medium">{s.recipient.name}</p>
            {s.recipient.addressLine1 && <p>{s.recipient.addressLine1}</p>}
            {s.recipient.addressLine2 && <p>{s.recipient.addressLine2}</p>}
            <p>
              {[s.recipient.postalCode, s.recipient.city].filter(Boolean).join(' ')} ·{' '}
              {s.recipient.countryCode}
            </p>
            {s.recipient.phone && <p className="text-muted-foreground">{s.recipient.phone}</p>}
            {s.recipient.email && <p className="text-muted-foreground">{s.recipient.email}</p>}
            {s.recipient.instructions && <p className="pt-1 italic">{s.recipient.instructions}</p>}
            {s.recipient.addressLine1 === undefined && (
              <p className="text-xs text-muted-foreground">{t('recipientRestricted')}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('routing')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row
              label={t('shipper')}
              value={s.customer ? (s.customer.companyName ?? s.customer.name) : '—'}
            />
            <Row
              label={t('origin')}
              value={s.originAgency ? `${s.originAgency.code} — ${s.originAgency.name}` : '—'}
            />
            <Row
              label={t('destination')}
              value={
                s.destinationAgency
                  ? `${s.destinationAgency.code} — ${s.destinationAgency.name}`
                  : '—'
              }
            />
            <Row label={t('courier')} value={s.assignedCourier?.displayName ?? '—'} />
            <Row
              label={t('tour')}
              value={
                s.currentTour ? (
                  <Link
                    href={`/dashboard/tours/${s.currentTour.id}`}
                    className="text-brand hover:underline"
                  >
                    {s.currentTour.code}
                  </Link>
                ) : (
                  '—'
                )
              }
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('parcel')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {s.bookingSource === 'ONLINE' && (
              <div className="space-y-1 rounded-md bg-accent/60 p-2 text-xs">
                <p className="font-semibold uppercase tracking-wide text-accent-foreground">
                  {t('onlineBooking')} · {ts2(s.serviceLevel ?? 'STANDARD')}
                </p>
                {s.quotedPriceMinor != null && s.currency && (
                  <p>
                    {t('quotedPrice')}: {formatMoney(s.quotedPriceMinor / 100, s.currency, locale)}
                  </p>
                )}
                {s.pickupAddress && (
                  <p>
                    {t('pickupAt')}:{' '}
                    {[
                      s.pickupAddress.addressLine1,
                      s.pickupAddress.postalCode,
                      s.pickupAddress.city,
                    ]
                      .filter(Boolean)
                      .join(', ')}{' '}
                    · {s.pickupAddress.phone}
                  </p>
                )}
              </div>
            )}
            <Row
              label={t('weight')}
              value={s.weightGrams ? `${(s.weightGrams / 1000).toLocaleString(locale)} kg` : '—'}
            />
            <Row
              label={t('dimensions')}
              value={
                s.lengthCm ? `${s.lengthCm} × ${s.widthCm ?? '?'} × ${s.heightCm ?? '?'} cm` : '—'
              }
            />
            <Row
              label={t('eta')}
              value={
                s.estimatedDeliveryAt ? formatDate(s.estimatedDeliveryAt, locale, tz) : t('noEta')
              }
            />
            <Row label={t('pickedUp')} value={formatDateTime(s.pickedUpAt, locale, tz)} />
            <Row label={t('delivered')} value={formatDateTime(s.deliveredAt, locale, tz)} />
            {s.description && <p className="pt-1">{s.description}</p>}
            {s.deliveryInstructions && <p className="italic">{s.deliveryInstructions}</p>}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('history')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ShipmentTimeline events={s.events} timeZone={tz} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('proofs')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {s.proofs.length === 0 && <p className="text-muted-foreground">{t('noProof')}</p>}
            {s.proofs.map(p => (
              <div key={p.id} className="rounded-md border p-3">
                <p className="font-medium">{to(p.outcome)}</p>
                <p className="text-muted-foreground">{formatDateTime(p.occurredAt, locale, tz)}</p>
                {p.recipientName && <p>{t('receivedBy', { name: p.recipientName })}</p>}
                <p className="mt-1 flex gap-3 text-xs text-muted-foreground">
                  {p.hasSignature && (
                    <span className="inline-flex items-center gap-1">
                      <FileSignature className="h-3 w-3" /> {t('signature')}
                    </span>
                  )}
                  {p.hasPhoto && (
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3 w-3" /> {t('photo')}
                    </span>
                  )}
                </p>
              </div>
            ))}
            {s.proofs.some(p => p.hasPhoto || p.hasSignature) &&
              can(user, Perm.PROOFS_READ) &&
              !showProofs && (
                <Button variant="outline" size="sm" onClick={() => setShowProofs(true)}>
                  {t('viewProofFiles')}
                </Button>
              )}
            {showProofs && (
              <>
                <p className="text-xs text-muted-foreground">{t('proofAccessLogged')}</p>
                {proofs.isLoading && <LoadingRows rows={1} />}
                {proofs.isError && (
                  <ErrorState error={proofs.error} onRetry={() => proofs.refetch()} />
                )}
                {proofs.data?.map(p => (
                  <div key={p.id} className="space-y-2">
                    {p.signatureUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
                      <img
                        src={p.signatureUrl}
                        alt={t('signature')}
                        className="w-full rounded border bg-white"
                      />
                    )}
                    {p.photoUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
                      <img src={p.photoUrl} alt={t('photo')} className="w-full rounded border" />
                    )}
                    {p.comment && <p className="text-sm">{p.comment}</p>}
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <ShipmentActionDialog shipment={s} kind={action} onClose={() => setAction(null)} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

/** Departure agency → arrival (collection point, or the recipient's address). */
function JourneyCard({
  shipment: s,
  notLocated,
  hidden,
}: {
  shipment: ShipmentDetail;
  notLocated: string;
  hidden: string;
}) {
  const tp = useTranslations('app.newShipment.point');
  const agency = (a: AgencyPlace, kind: string): RoutePoint => ({
    kind,
    title: `${a.name} (${a.code})`,
    lines: addressLines(a),
    latitude: a.latitude,
    longitude: a.longitude,
  });
  const r = s.recipient;
  const arrival: RoutePoint | null =
    s.serviceLevel === 'RELAY' && s.destinationAgency
      ? agency(s.destinationAgency, tp('relay'))
      : {
          kind: tp('home'),
          title: r.name,
          // Staff without access to recipients only see the town.
          lines: r.addressLine1 !== undefined ? addressLines(r) : [`${r.city} · ${r.countryCode}`, hidden],
          latitude: r.latitude,
          longitude: r.longitude,
        };
  return (
    <ShipmentRoute
      departure={s.originAgency ? agency(s.originAgency, tp('agency')) : null}
      arrival={arrival}
      // A hidden address has no position to show: nothing is "missing".
      notLocatedHint={r.addressLine1 !== undefined ? notLocated : undefined}
    />
  );
}
