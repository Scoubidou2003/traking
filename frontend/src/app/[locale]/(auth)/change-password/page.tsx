'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { AuthCard, FormError } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/form-controls';
import { authService } from '@/services/auth/authService';
import { useAuthStore } from '@/stores/auth.store';
import { apiError } from '@/lib/logistics/format';
import {
  changeInitialPasswordSchema,
  type ChangeInitialPasswordValues,
} from '@/lib/validations/authValidations';

/** First sign-in with a temporary password handed out by an administrator. */
export default function ChangePasswordPage() {
  const t = useTranslations('app.auth');
  const router = useRouter();
  const qc = useQueryClient();
  const { user, isAuthReady, logout } = useAuthStore();
  const form = useForm<ChangeInitialPasswordValues>({
    resolver: zodResolver(changeInitialPasswordSchema),
  });

  useEffect(() => {
    if (isAuthReady && !user) router.replace('/login');
  }, [isAuthReady, user, router]);

  const mutation = useMutation({
    mutationFn: (v: ChangeInitialPasswordValues) =>
      authService.changeInitialPassword(v.currentPassword, v.password),
    meta: { silent: true },
    onSuccess: () => {
      // The API revokes every session after the change: sign in again.
      logout();
      qc.clear();
      router.replace('/login?changed=1');
    },
  });

  const err = (name: keyof ChangeInitialPasswordValues) => {
    const m = form.formState.errors[name]?.message;
    return m ? t(`policy.${m}`) : undefined;
  };

  return (
    <AuthCard title={t('changeTitle')} description={t('changeDescription')}>
      <form className="space-y-4" onSubmit={form.handleSubmit(v => mutation.mutate(v))}>
        <Field
          label={t('temporaryPassword')}
          htmlFor="currentPassword"
          error={err('currentPassword')}
        >
          <Input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            {...form.register('currentPassword')}
          />
        </Field>
        <Field
          label={t('newPassword')}
          htmlFor="password"
          error={err('password')}
          hint={t('policy.hint')}
        >
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            {...form.register('password')}
          />
        </Field>
        <Field
          label={t('confirmPassword')}
          htmlFor="confirmPassword"
          error={err('confirmPassword')}
        >
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            {...form.register('confirmPassword')}
          />
        </Field>
        <FormError message={mutation.error ? apiError(mutation.error).message : null} />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {t('changeSubmit')}
        </Button>
      </form>
    </AuthCard>
  );
}
