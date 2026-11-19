'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Textarea } from '@/components/ui/form-controls';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { FormError } from '@/components/auth/AuthCard';
import { SignaturePad } from '@/components/courier/SignaturePad';
import { PhotoCapture } from '@/components/courier/PhotoCapture';
import { useCourierApp } from '@/providers/CourierProvider';
import { useCourierMe, useMission } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, newIdempotencyKey } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';
import type { DeliveryOutcome, ProofPolicy } from '@/types/logistics';

const REASONS = ['absent', 'refused', 'wrongAddress', 'access', 'damaged', 'other'] as const;

function needs(policy: ProofPolicy, signature: boolean, photo: boolean): boolean {
  switch (policy) {
    case 'NONE':
      return true;
    case 'SIGNATURE':
      return signature;
    case 'PHOTO':
      return photo;
    case 'SIGNATURE_OR_PHOTO':
      return signature || photo;
    case 'SIGNATURE_AND_PHOTO':
      return signature && photo;
  }
}

function ProofContent() {
  const t = useTranslations('app.proof');
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const shipmentId = params.get('shipment') ?? '';
  const me = useCourierMe();
  const mission = useMission(shipmentId);
  const { online, tracking } = useCourierApp();

  const [outcome, setOutcome] = useState<DeliveryOutcome>(
    params.get('outcome') === 'ATTEMPTED' ? 'ATTEMPTED' : 'DELIVERED'
  );
  const [recipientName, setRecipientName] = useState('');
  const [reason, setReason] = useState<(typeof REASONS)[number] | ''>('');
  const [reasonText, setReasonText] = useState('');
  const [comment, setComment] = useState('');
  const [signature, setSignature] = useState<Blob | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  // One key per hand-over: retrying after a network error can never record it twice.
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!shipmentId) return <p className="text-sm text-muted-foreground">{t('noShipment')}</p>;
  if (mission.isLoading || me.isLoading) return <LoadingRows rows={4} />;
  if (mission.isError || !mission.data)
    return <ErrorState error={mission.error} onRetry={() => mission.refetch()} />;

  const policy = me.data?.proofPolicy ?? 'SIGNATURE_OR_PHOTO';
  const nameRequired = me.data?.requireRecipientName ?? true;
  const delivered = outcome === 'DELIVERED';
  const fullReason = reason === 'other' ? reasonText.trim() : reason ? t(`reasons.${reason}`) : '';
  const ready = delivered
    ? needs(policy, !!signature, !!photo) && (!nameRequired || recipientName.trim().length > 0)
    : fullReason.length > 0;

  const submit = async () => {
    setBusy(true);
    setError(null);
    // Best effort: where the hand-over happened, from the tracker's last fix.
    const position = tracking.status === 'active' ? await currentPosition() : null;
    try {
      await logisticsApi.submitProof(shipmentId, {
        outcome,
        idempotencyKey,
        occurredAt: new Date().toISOString(),
        recipientName: delivered ? recipientName.trim() || undefined : undefined,
        reason: delivered ? undefined : fullReason,
        comment: comment.trim() || undefined,
        signature: delivered ? signature : null,
        photo,
        ...(position ?? {}),
      });
      await qc.invalidateQueries({ queryKey: ['courier'] });
      setDone(true);
    } catch (err) {
      const info = apiError(err);
      if (info.isNetwork) setError(t('networkRetry'));
      else if (info.code === 'PROOF_MISSING') setError(t('missingProofs'));
      else if (info.code === 'ALREADY_DELIVERED') setDone(true);
      else setError(info.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-4 rounded-xl border bg-card p-6 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
        <p className="text-lg font-semibold">
          {delivered ? t('deliveredDone') : t('reportedDone')}
        </p>
        <p className="font-code text-sm text-muted-foreground">{mission.data.trackingNumber}</p>
        <div className="grid gap-2">
          <Button size="lg" className="h-12" onClick={() => router.push('/courier/missions')}>
            {t('nextMission')}
          </Button>
          <Button variant="outline" onClick={() => router.push('/courier')}>
            {t('backHome')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <Link
        href={`/courier/missions/${shipmentId}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {mission.data.recipient.name}
      </Link>
      <div>
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="font-code text-sm text-muted-foreground">{mission.data.trackingNumber}</p>
      </div>

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('outcome')}>
        {(['DELIVERED', 'ATTEMPTED', 'FAILED'] as const).map(o => (
          <button
            type="button"
            key={o}
            role="radio"
            aria-checked={outcome === o}
            onClick={() => setOutcome(o)}
            className={cn(
              'min-h-14 rounded-lg border px-2 text-sm font-medium',
              outcome === o
                ? o === 'DELIVERED'
                  ? 'border-success bg-success/10 text-success'
                  : 'border-warning bg-warning/10 text-warning'
                : 'bg-card'
            )}
          >
            {t(`outcomes.${o}`)}
          </button>
        ))}
      </div>

      {delivered ? (
        <>
          <p className="rounded-md bg-muted p-3 text-sm">{t(`policyHint.${policy}`)}</p>
          <Field
            label={nameRequired ? t('recipientNameRequired') : t('recipientName')}
            htmlFor="rname"
          >
            <Input
              id="rname"
              value={recipientName}
              onChange={e => setRecipientName(e.target.value)}
              className="h-12"
              autoComplete="off"
            />
          </Field>
          {policy !== 'PHOTO' && (
            <section className="space-y-2">
              <h2 className="text-sm font-medium">{t('signature')}</h2>
              <p className="text-xs text-muted-foreground">{t('signatureExplain')}</p>
              <SignaturePad onChange={setSignature} />
            </section>
          )}
        </>
      ) : (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">{t('reason')}</h2>
          <div className="grid grid-cols-2 gap-2">
            {REASONS.map(r => (
              <button
                type="button"
                key={r}
                onClick={() => setReason(r)}
                className={cn(
                  'min-h-12 rounded-lg border px-2 text-sm',
                  reason === r ? 'border-brand bg-accent' : 'bg-card'
                )}
              >
                {t(`reasons.${r}`)}
              </button>
            ))}
          </div>
          {reason === 'other' && (
            <Textarea
              value={reasonText}
              onChange={e => setReasonText(e.target.value)}
              maxLength={280}
              aria-label={t('reason')}
            />
          )}
        </section>
      )}

      {(policy !== 'SIGNATURE' || !delivered) && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">{delivered ? t('photo') : t('photoOptional')}</h2>
          <PhotoCapture onChange={setPhoto} />
        </section>
      )}

      <Field label={t('comment')} htmlFor="comment">
        <Textarea
          id="comment"
          value={comment}
          onChange={e => setComment(e.target.value)}
          maxLength={500}
          rows={2}
        />
      </Field>

      {!online && (
        <p className="rounded-md bg-warning/10 p-3 text-sm text-warning">{t('offlineNotice')}</p>
      )}
      <FormError message={error} />
      <Button
        type="submit"
        size="lg"
        className="h-14 w-full text-base"
        disabled={!ready || busy || !online}
      >
        {busy ? t('sending') : delivered ? t('confirmDelivery') : t('confirmReport')}
      </Button>
    </form>
  );
}

/** One quick fix for the proof record; never blocks the hand-over if unavailable. */
function currentPosition(): Promise<{
  latitude: number;
  longitude: number;
  accuracyM?: number;
} | null> {
  return new Promise(resolve => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p =>
        resolve({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracyM: p.coords.accuracy,
        }),
      () => resolve(null),
      { maximumAge: 60_000, timeout: 5_000 }
    );
  });
}

export default function DeliveryProofPage() {
  return (
    <Suspense>
      <ProofContent />
    </Suspense>
  );
}
