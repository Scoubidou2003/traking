'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { FormError } from '@/components/auth/AuthCard';
import {
  lk,
  useAgencies,
  useCouriers,
  useInvalidatingMutation,
  useTours,
} from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, newIdempotencyKey } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';
import { SHIPMENT_STATUSES, type ShipmentDetail, type ShipmentStatus } from '@/types/logistics';

/** Statuses whose transition requires a reason (mirrors the API state machine). */
const NEEDS_REASON: ShipmentStatus[] = [
  'CANCELLED',
  'ON_HOLD',
  'DELIVERY_ATTEMPTED',
  'DELIVERY_FAILED',
  'RETURN_IN_PROGRESS',
];
const HUB_STATUSES: ShipmentStatus[] = ['AT_ORIGIN_HUB', 'AT_DESTINATION_HUB'];

type Kind = 'transition' | 'assign' | 'unassign' | 'cancel' | 'correct' | 'edit';

function useShipmentMutation<T>(id: string, fn: (v: T) => Promise<unknown>) {
  return useInvalidatingMutation(fn, [lk.shipment(id), ['shipments'], ['tours'], ['dashboard']], {
    silent: true,
  });
}

export function ShipmentActionDialog({
  shipment,
  kind,
  onClose,
}: {
  shipment: ShipmentDetail;
  kind: Kind | null;
  onClose: () => void;
}) {
  const t = useTranslations('app.shipmentDetail');
  const tc = useTranslations('app.common');
  if (!kind) return null;
  const titles: Record<Kind, string> = {
    transition: t('changeStatus'),
    assign: shipment.assignedCourier ? t('reassign') : t('assign'),
    unassign: t('unassign'),
    cancel: t('cancelShipment'),
    correct: t('correct'),
    edit: t('edit'),
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={titles[kind]} closeLabel={tc('close')}>
        {kind === 'transition' && <TransitionForm shipment={shipment} onDone={onClose} />}
        {kind === 'assign' && <AssignForm shipment={shipment} onDone={onClose} />}
        {kind === 'unassign' && <ReasonForm shipment={shipment} kind="unassign" onDone={onClose} />}
        {kind === 'cancel' && <ReasonForm shipment={shipment} kind="cancel" onDone={onClose} />}
        {kind === 'correct' && <CorrectForm shipment={shipment} onDone={onClose} />}
        {kind === 'edit' && <EditForm shipment={shipment} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function TransitionForm({ shipment, onDone }: { shipment: ShipmentDetail; onDone: () => void }) {
  const t = useTranslations('app.shipmentDetail');
  const ts = useTranslations('app.status');
  const agencies = useAgencies();
  const [status, setStatus] = useState<ShipmentStatus | ''>(shipment.availableTransitions[0] ?? '');
  const [reason, setReason] = useState('');
  const [agencyId, setAgencyId] = useState('');
  const [key] = useState(newIdempotencyKey);
  const m = useShipmentMutation(shipment.id, () =>
    logisticsApi.transitionShipment(shipment.id, {
      status: status as ShipmentStatus,
      reason: reason.trim() || undefined,
      agencyId: agencyId || undefined,
      idempotencyKey: key,
    })
  );
  if (shipment.availableTransitions.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('noTransitions')}</p>;
  }
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault();
        m.mutate(undefined, {
          onSuccess: () => (toastService.success(t('statusUpdated')), onDone()),
        });
      }}
    >
      <Field label={t('newStatus')} htmlFor="status">
        <Select
          id="status"
          value={status}
          onChange={e => setStatus(e.target.value as ShipmentStatus)}
        >
          {shipment.availableTransitions.map(s => (
            <option key={s} value={s}>
              {ts(s)}
            </option>
          ))}
        </Select>
      </Field>
      {status && HUB_STATUSES.includes(status) && (
        <Field label={t('agency')} htmlFor="agency" hint={t('agencyHint')}>
          <Select id="agency" value={agencyId} onChange={e => setAgencyId(e.target.value)}>
            <option value="">{t('defaultAgency')}</option>
            {agencies.data?.map(a => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field
        label={status && NEEDS_REASON.includes(status) ? t('reasonRequired') : t('reasonOptional')}
        htmlFor="reason"
      >
        <Textarea
          id="reason"
          value={reason}
          onChange={e => setReason(e.target.value)}
          maxLength={300}
        />
      </Field>
      <FormError message={m.error ? apiError(m.error).message : null} />
      <Button
        type="submit"
        className="w-full"
        disabled={m.isPending || !status || (NEEDS_REASON.includes(status) && !reason.trim())}
      >
        {t('confirm')}
      </Button>
    </form>
  );
}

function AssignForm({ shipment, onDone }: { shipment: ShipmentDetail; onDone: () => void }) {
  const t = useTranslations('app.shipmentDetail');
  const couriers = useCouriers();
  const [courierId, setCourierId] = useState(shipment.assignedCourier?.id ?? '');
  const [tourId, setTourId] = useState('');
  const tours = useTours({ courierId: courierId || undefined });
  const openTours = (tours.data?.data ?? []).filter(x =>
    ['PLANNED', 'READY', 'IN_PROGRESS', 'PAUSED'].includes(x.status)
  );
  const m = useShipmentMutation(shipment.id, () =>
    logisticsApi.assignShipment(shipment.id, { courierId, tourId: tourId || undefined })
  );
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault();
        m.mutate(undefined, { onSuccess: () => (toastService.success(t('assigned')), onDone()) });
      }}
    >
      <Field label={t('courier')} htmlFor="courier">
        <Select
          id="courier"
          value={courierId}
          onChange={e => {
            setCourierId(e.target.value);
            setTourId('');
          }}
          required
        >
          <option value="">{t('chooseCourier')}</option>
          {couriers.data
            ?.filter(c => c.isActive)
            .map(c => (
              <option key={c.id} value={c.id}>
                {c.displayName}
                {c.activeTour ? ` · ${c.activeTour.code}` : ''}
              </option>
            ))}
        </Select>
      </Field>
      {courierId && (
        <Field label={t('tour')} htmlFor="tour" hint={t('tourHint')}>
          <Select id="tour" value={tourId} onChange={e => setTourId(e.target.value)}>
            <option value="">{t('noTour')}</option>
            {openTours.map(x => (
              <option key={x.id} value={x.id}>
                {x.code} ({x.plannedDate.slice(0, 10)})
              </option>
            ))}
          </Select>
        </Field>
      )}
      <FormError message={m.error ? apiError(m.error).message : null} />
      <Button type="submit" className="w-full" disabled={m.isPending || !courierId}>
        {t('confirm')}
      </Button>
    </form>
  );
}

function ReasonForm({
  shipment,
  kind,
  onDone,
}: {
  shipment: ShipmentDetail;
  kind: 'cancel' | 'unassign';
  onDone: () => void;
}) {
  const t = useTranslations('app.shipmentDetail');
  const [reason, setReason] = useState('');
  const m = useShipmentMutation(shipment.id, () =>
    kind === 'cancel'
      ? logisticsApi.cancelShipment(shipment.id, reason.trim())
      : logisticsApi.unassignShipment(shipment.id, reason.trim() || undefined)
  );
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault();
        m.mutate(undefined, { onSuccess: () => (toastService.success(t('done')), onDone()) });
      }}
    >
      <p className="text-sm text-muted-foreground">
        {kind === 'cancel' ? t('cancelWarning') : t('unassignWarning')}
      </p>
      <Field label={kind === 'cancel' ? t('reasonRequired') : t('reasonOptional')} htmlFor="reason">
        <Textarea
          id="reason"
          value={reason}
          onChange={e => setReason(e.target.value)}
          maxLength={300}
        />
      </Field>
      <FormError message={m.error ? apiError(m.error).message : null} />
      <Button
        type="submit"
        variant={kind === 'cancel' ? 'destructive' : 'default'}
        className="w-full"
        disabled={m.isPending || (kind === 'cancel' && !reason.trim())}
      >
        {t('confirm')}
      </Button>
    </form>
  );
}

function CorrectForm({ shipment, onDone }: { shipment: ShipmentDetail; onDone: () => void }) {
  const t = useTranslations('app.shipmentDetail');
  const ts = useTranslations('app.status');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<ShipmentStatus | ''>('');
  const [eventId, setEventId] = useState('');
  const m = useShipmentMutation(shipment.id, () =>
    logisticsApi.correctShipment(shipment.id, {
      reason: reason.trim(),
      status: status || undefined,
      correctsEventId: eventId || undefined,
    })
  );
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault();
        m.mutate(undefined, { onSuccess: () => (toastService.success(t('corrected')), onDone()) });
      }}
    >
      <p className="rounded-md bg-warning/10 p-3 text-sm">{t('correctWarning')}</p>
      <Field label={t('erroneousEvent')} htmlFor="event">
        <Select id="event" value={eventId} onChange={e => setEventId(e.target.value)}>
          <option value="">—</option>
          {shipment.events.map(ev => (
            <option key={ev.id} value={ev.id}>
              {ev.occurredAt.slice(0, 16).replace('T', ' ')} ·{' '}
              {ev.toStatus ? ts(ev.toStatus) : ev.type}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('forceStatus')} htmlFor="force" hint={t('forceStatusHint')}>
        <Select
          id="force"
          value={status}
          onChange={e => setStatus(e.target.value as ShipmentStatus)}
        >
          <option value="">{t('keepStatus')}</option>
          {SHIPMENT_STATUSES.filter(s => s !== 'DELIVERED' && s !== shipment.status).map(s => (
            <option key={s} value={s}>
              {ts(s)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('reasonRequired')} htmlFor="reason">
        <Textarea
          id="reason"
          value={reason}
          onChange={e => setReason(e.target.value)}
          maxLength={500}
        />
      </Field>
      <FormError message={m.error ? apiError(m.error).message : null} />
      <Button type="submit" className="w-full" disabled={m.isPending || !reason.trim()}>
        {t('confirm')}
      </Button>
    </form>
  );
}

function EditForm({ shipment, onDone }: { shipment: ShipmentDetail; onDone: () => void }) {
  const t = useTranslations('app.shipmentDetail');
  const [eta, setEta] = useState(shipment.estimatedDeliveryAt?.slice(0, 10) ?? '');
  const [instructions, setInstructions] = useState(shipment.deliveryInstructions ?? '');
  const [phone, setPhone] = useState(shipment.recipient.phone ?? '');
  const m = useShipmentMutation(shipment.id, () =>
    logisticsApi.updateShipment(shipment.id, {
      estimatedDeliveryAt: eta ? new Date(eta).toISOString() : null,
      deliveryInstructions: instructions,
      ...(phone && phone !== shipment.recipient.phone && { recipient: { phone } }),
    })
  );
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault();
        m.mutate(undefined, { onSuccess: () => (toastService.success(t('saved')), onDone()) });
      }}
    >
      <Field label={t('eta')} htmlFor="eta" hint={t('etaHint')}>
        <Input id="eta" type="date" value={eta} onChange={e => setEta(e.target.value)} />
      </Field>
      <Field label={t('deliveryInstructions')} htmlFor="instructions">
        <Textarea
          id="instructions"
          value={instructions}
          onChange={e => setInstructions(e.target.value)}
          maxLength={500}
        />
      </Field>
      {shipment.recipient.phone !== undefined && (
        <Field label={t('recipientPhone')} htmlFor="phone" hint={t('phoneFormat')}>
          <Input id="phone" type="tel" value={phone} onChange={e => setPhone(e.target.value)} />
        </Field>
      )}
      <FormError message={m.error ? apiError(m.error).message : null} />
      <Button type="submit" className="w-full" disabled={m.isPending}>
        {t('save')}
      </Button>
    </form>
  );
}
