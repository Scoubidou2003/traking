'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/form-controls';
import { FormError } from '@/components/auth/AuthCard';
import { authService } from '@/services/auth/authService';
import { useAuthStore } from '@/stores/auth.store';
import { passwordSchema } from '@/lib/validations/authValidations';
import { apiError, fullName } from '@/lib/logistics/format';

export default function CustomerProfilePage() {
  const t = useTranslations('app.customerSpace');
  const tp = useTranslations('app.auth.policy');
  const { user } = useAuthStore();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const policy = next ? passwordSchema.safeParse(next) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border bg-card p-6">
        <h1 className="mb-4 text-lg font-semibold">{t('profile')}</h1>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t('name')}</dt>
            <dd>{user ? fullName(user) : ''}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t('email')}</dt>
            <dd>{user?.email}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">{t('dataNote')}</p>
      </section>
      <form
        className="space-y-4 rounded-2xl border bg-card p-6"
        onSubmit={async e => {
          e.preventDefault();
          setError(null);
          setDone(null);
          try {
            setDone(await authService.changePassword(current, next));
            setCurrent('');
            setNext('');
          } catch (err) {
            setError(apiError(err).message);
          }
        }}
      >
        <h2 className="font-semibold">{t('changePassword')}</h2>
        <Field label={t('currentPassword')} htmlFor="cp">
          <Input
            id="cp"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={e => setCurrent(e.target.value)}
          />
        </Field>
        <Field
          label={t('newPassword')}
          htmlFor="np"
          hint={tp('hint')}
          error={policy && !policy.success ? tp(policy.error.issues[0].message) : undefined}
        >
          <Input
            id="np"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={e => setNext(e.target.value)}
          />
        </Field>
        <FormError message={error} />
        {done && <p className="rounded-md bg-success/10 p-3 text-sm text-success">{done}</p>}
        <Button type="submit" disabled={!current || !policy?.success}>
          {t('save')}
        </Button>
      </form>
    </div>
  );
}
