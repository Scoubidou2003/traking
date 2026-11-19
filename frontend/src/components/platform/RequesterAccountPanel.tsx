'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Building2, ShieldAlert, UserCheck, UserPlus, UserSearch } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/logistics/format';
import type { ContactMessage } from '@/types/logistics';

/** Approval is impossible when the request email already runs a company or the platform. */
export function approvalBlocked(m: ContactMessage) {
  const a = m.account;
  return !!a && a.matchedBy === 'EMAIL' && a.kind !== 'INDIVIDUAL';
}

/**
 * What the platform team needs to judge a business request: does the requester
 * already have an account (same email, or else same phone), of which kind and
 * with which history, and what approving will do.
 */
export function RequesterAccountPanel({
  request: m,
  onApprove,
}: {
  request: ContactMessage;
  onApprove: () => void;
}) {
  const t = useTranslations('app.platform.requester');
  const locale = useLocale();
  const a = m.account;
  const blocked = approvalBlocked(m);
  const canApprove = m.status !== 'REJECTED' && !blocked;

  let icon = <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />;
  let title = t('none');
  let effect = t('effectCreate', { email: m.email });
  let tone: 'neutral' | 'success' | 'warning' | 'danger' = 'neutral';
  if (a?.matchedBy === 'EMAIL' && a.kind === 'INDIVIDUAL') {
    icon = <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />;
    title = t('individual');
    effect = t('effectConvert');
    tone = 'success';
  } else if (a?.matchedBy === 'EMAIL' && a.kind === 'ORGANIZATION_MEMBER') {
    icon = <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />;
    title = t('member', { organization: a.organizationName ?? '' });
    effect = t('effectBlockedMember');
    tone = 'danger';
  } else if (a?.matchedBy === 'EMAIL' && a.kind === 'PLATFORM') {
    icon = <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />;
    title = t('platform');
    effect = t('effectBlockedPlatform');
    tone = 'danger';
  } else if (a?.matchedBy === 'PHONE') {
    icon = <UserSearch className="mt-0.5 h-4 w-4 shrink-0 text-warning" />;
    title = t('phoneMatch', { email: a.email });
    effect = t('effectPhoneMatch', { email: m.email });
    tone = 'warning';
  }

  return (
    <div className="mt-3 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="flex items-start gap-2 font-medium">
            {icon}
            <span>
              {title}{' '}
              {a && (
                <Badge tone={tone}>{a.matchedBy === 'EMAIL' ? t('byEmail') : t('byPhone')}</Badge>
              )}
            </span>
          </p>
          {a && (
            <ul className="ml-6 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
              {a.name && <li>{a.name}</li>}
              <li>{t('since', { date: formatDate(a.createdAt, locale) })}</li>
              <li>{a.isEmailVerified ? t('emailVerified') : t('emailNotVerified')}</li>
              <li>{t('shipments', { count: a.shipmentsCount })}</li>
              {a.phone && <li>{a.phone}</li>}
              <li>
                {a.lastLoginAt
                  ? t('lastLogin', { date: formatDate(a.lastLoginAt, locale) })
                  : t('neverLoggedIn')}
              </li>
            </ul>
          )}
          <p className="ml-6 text-xs text-muted-foreground">{effect}</p>
        </div>
        {canApprove && (
          <Button size="sm" onClick={onApprove}>
            <Building2 /> {t('approve')}
          </Button>
        )}
      </div>
    </div>
  );
}
