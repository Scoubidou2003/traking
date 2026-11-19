'use client';

import { useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2, CloudOff, Info, PackageX, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ScanResponse } from '@/types/logistics';
import type { ApiErrorInfo } from '@/lib/logistics/format';

export type ScanOutcome =
  | { kind: 'ok'; response: ScanResponse }
  | { kind: 'queued'; code: string }
  | { kind: 'error'; error: ApiErrorInfo; code: string };

/**
 * Immediate, unambiguous feedback after a scan: one colour and one sentence
 * per outcome (accepted, duplicate, unknown, not yours, wrong status, network,
 * pending sync).
 */
export function ScanFeedback({ outcome }: { outcome: ScanOutcome | null }) {
  const t = useTranslations('app.scan');
  const ts = useTranslations('app.status');
  if (!outcome) return null;

  let tone: 'success' | 'info' | 'warning' | 'danger' = 'info';
  let Icon = Info;
  let title = '';
  let body: string | undefined;

  if (outcome.kind === 'ok') {
    const { result, shipment } = outcome.response;
    body = `${shipment.trackingNumber} · ${ts(shipment.status)}`;
    if (result === 'ACCEPTED') [tone, Icon, title] = ['success', CheckCircle2, t('accepted')];
    else if (result === 'ALREADY_PROCESSED')
      [tone, Icon, title] = ['info', Info, t('alreadyProcessed')];
    else if (result === 'PROOF_REQUIRED') [tone, Icon, title] = ['info', Info, t('proofRequired')];
    else [tone, Icon, title] = ['info', Info, t('identified')];
  } else if (outcome.kind === 'queued') {
    [tone, Icon, title, body] = ['warning', CloudOff, t('queued'), outcome.code];
  } else {
    const { error } = outcome;
    body = outcome.code;
    if (error.isNetwork) [tone, Icon, title] = ['warning', CloudOff, t('networkError')];
    else if (error.status === 404) [tone, Icon, title] = ['danger', PackageX, t('unknown')];
    else if (error.code === 'NOT_ASSIGNED')
      [tone, Icon, title] = ['danger', ShieldAlert, t('notAssigned')];
    else if (error.code === 'INVALID_TRANSITION')
      [tone, Icon, title] = ['danger', AlertTriangle, t('invalidStatus')];
    else if (error.code === 'TOUR_NOT_STARTED')
      [tone, Icon, title] = ['warning', AlertTriangle, t('tourNotStarted')];
    else if (error.status === 400) [tone, Icon, title] = ['danger', PackageX, t('invalidCode')];
    else [tone, Icon, title, body] = ['danger', AlertTriangle, t('failed'), error.message];
  }

  return (
    <div
      role="status"
      aria-live="assertive"
      className={cn(
        'flex items-start gap-3 rounded-xl border p-4',
        tone === 'success' && 'border-success/30 bg-success/10 text-success',
        tone === 'info' && 'border-info/30 bg-info/10 text-info',
        tone === 'warning' && 'border-warning/30 bg-warning/10 text-warning',
        tone === 'danger' && 'border-destructive/30 bg-destructive/10 text-destructive'
      )}
    >
      <Icon className="mt-0.5 h-6 w-6 shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {body && <p className="font-code break-all text-sm opacity-90">{body}</p>}
      </div>
    </div>
  );
}
