'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { KeyRound, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Select } from '@/components/ui/form-controls';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import {
  ErrorState,
  LoadingRows,
  PageHeader,
  TemporaryPasswordNotice,
} from '@/components/app/states';
import { FormError } from '@/components/auth/AuthCard';
import { lk, useInvalidatingMutation, useMembers } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { apiError, formatDateTime, fullName } from '@/lib/logistics/format';
import type { Member } from '@/types/logistics';

/** Organization roles, highest rank first (must match the API catalogue). */
const ROLES = [
  { name: 'ORGANIZATION_OWNER', rank: 80 },
  { name: 'ORGANIZATION_ADMIN', rank: 70 },
  { name: 'DISPATCHER', rank: 50 },
  { name: 'CUSTOMER_SUPPORT', rank: 40 },
  { name: 'COURIER', rank: 20 },
  { name: 'READ_ONLY', rank: 15 },
];

export default function UsersPage() {
  const t = useTranslations('app.users');
  const tr = useTranslations('app.roles');
  const locale = useLocale();
  const { user } = useAuthStore();
  const members = useMembers();
  const [creating, setCreating] = useState(false);
  const [reset, setReset] = useState<{ email: string; password: string } | null>(null);
  const manage = can(user, Perm.MEMBERS_MANAGE);
  const me = members.data?.find(m => m.id === user?.id);
  const myRank = me?.rank ?? 0;
  const assignable = ROLES.filter(r => r.rank < myRank);

  const update = useInvalidatingMutation(
    ({ id, body }: { id: string; body: { role?: string; isActive?: boolean } }) =>
      logisticsApi.updateMember(id, body),
    [lk.members, lk.couriers]
  );
  const resetPassword = useInvalidatingMutation(
    (m: Member) => logisticsApi.resetMemberPassword(m.id),
    [lk.members]
  );

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          manage && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> {t('new')}
            </Button>
          )
        }
      />
      <div className="rounded-lg border bg-card">
        {members.isLoading && <LoadingRows />}
        {members.isError && <ErrorState error={members.error} onRetry={() => members.refetch()} />}
        {members.data && (
          <Table>
            <THead>
              <tr>
                <TH>{t('name')}</TH>
                <TH>{t('role')}</TH>
                <TH>{t('state')}</TH>
                <TH className="hidden md:table-cell">{t('lastLogin')}</TH>
                {manage && <TH />}
              </tr>
            </THead>
            <TBody>
              {members.data.map(m => {
                const editable = manage && m.id !== user?.id && m.rank < myRank;
                return (
                  <TR key={m.id}>
                    <TD>
                      <p className="font-medium">{fullName(m)}</p>
                      <p className="text-xs text-muted-foreground">{m.email}</p>
                    </TD>
                    <TD>
                      {editable ? (
                        <Select
                          aria-label={t('role')}
                          className="h-8 w-48"
                          value={m.roles[0] ?? ''}
                          disabled={update.isPending}
                          onChange={e =>
                            update.mutate({ id: m.id, body: { role: e.target.value } })
                          }
                        >
                          {assignable.map(r => (
                            <option key={r.name} value={r.name}>
                              {tr(r.name)}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        m.roles.map(r => tr(r)).join(', ')
                      )}
                    </TD>
                    <TD>
                      {!m.isActive ? (
                        <Badge>{t('inactive')}</Badge>
                      ) : m.pendingFirstLogin ? (
                        <Badge tone="warning">{t('pendingFirstLogin')}</Badge>
                      ) : (
                        <Badge tone="success">{t('active')}</Badge>
                      )}
                    </TD>
                    <TD className="hidden text-xs text-muted-foreground md:table-cell">
                      {formatDateTime(m.lastLoginAt, locale)}
                    </TD>
                    {manage && (
                      <TD className="whitespace-nowrap text-right">
                        {editable && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={resetPassword.isPending}
                              onClick={() => {
                                if (window.confirm(t('resetConfirm', { email: m.email })))
                                  resetPassword.mutate(m, {
                                    onSuccess: r =>
                                      setReset({ email: m.email, password: r.temporaryPassword }),
                                  });
                              }}
                            >
                              <KeyRound /> {t('resetPassword')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={update.isPending}
                              onClick={() => {
                                if (
                                  m.isActive &&
                                  !window.confirm(t('deactivateConfirm', { email: m.email }))
                                )
                                  return;
                                update.mutate({ id: m.id, body: { isActive: !m.isActive } });
                              }}
                            >
                              {m.isActive ? t('deactivate') : t('reactivate')}
                            </Button>
                          </>
                        )}
                      </TD>
                    )}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </div>
      {creating && (
        <CreateMemberDialog
          roles={assignable.map(r => r.name)}
          onClose={() => setCreating(false)}
        />
      )}
      {reset && (
        <Dialog open onOpenChange={o => !o && setReset(null)}>
          <DialogContent title={t('resetDone')}>
            <TemporaryPasswordNotice email={reset.email} password={reset.password} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function CreateMemberDialog({ roles, onClose }: { roles: string[]; onClose: () => void }) {
  const t = useTranslations('app.users');
  const tr = useTranslations('app.roles');
  const tc = useTranslations('app.common');
  const [f, setF] = useState({
    email: '',
    firstName: '',
    lastName: '',
    role: roles.includes('DISPATCHER') ? 'DISPATCHER' : (roles[0] ?? ''),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF(x => ({ ...x, [k]: e.target.value }));
  const m = useInvalidatingMutation(
    () =>
      logisticsApi.createMember({
        email: f.email.trim(),
        firstName: f.firstName.trim(),
        lastName: f.lastName.trim(),
        role: f.role,
      }),
    [lk.members, lk.couriers],
    { silent: true }
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={t('new')} description={t('newHint')} closeLabel={tc('close')}>
        {m.data ? (
          <div className="space-y-4">
            <TemporaryPasswordNotice email={m.data.email} password={m.data.temporaryPassword} />
            <Button className="w-full" onClick={onClose}>
              {tc('done')}
            </Button>
          </div>
        ) : (
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={e => {
              e.preventDefault();
              m.mutate(undefined);
            }}
          >
            <Field label={t('firstName')} htmlFor="firstName" required>
              <Input id="firstName" value={f.firstName} onChange={set('firstName')} required />
            </Field>
            <Field label={t('lastName')} htmlFor="lastName" required>
              <Input id="lastName" value={f.lastName} onChange={set('lastName')} required />
            </Field>
            <Field label={t('email')} htmlFor="email" required className="sm:col-span-2">
              <Input id="email" type="email" value={f.email} onChange={set('email')} required />
            </Field>
            <Field
              label={t('role')}
              htmlFor="role"
              required
              className="sm:col-span-2"
              hint={t(`roleHint.${f.role}`)}
            >
              <Select id="role" value={f.role} onChange={set('role')}>
                {roles.map(r => (
                  <option key={r} value={r}>
                    {tr(r)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <FormError message={m.error ? apiError(m.error).message : null} />
            </div>
            <Button type="submit" className="sm:col-span-2" disabled={m.isPending || !f.role}>
              {t('create')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
