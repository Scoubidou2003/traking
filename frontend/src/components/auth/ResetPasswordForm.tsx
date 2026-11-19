'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/form-controls';
import { FormError } from '@/components/auth/AuthCard';
import { useResetPassword } from '@/hooks/auth/useResetPassword';
import {
  resetPasswordSchema,
  type ResetPasswordFormValues,
} from '@/lib/validations/authValidations';
import { apiError } from '@/lib/logistics/format';

export function ResetPasswordForm() {
  const t = useTranslations('app.auth');
  const router = useRouter();
  const token = useSearchParams().get('token');
  const { mutate, isPending, error } = useResetPassword();
  const form = useForm<ResetPasswordFormValues>({ resolver: zodResolver(resetPasswordSchema) });

  if (!token) return <FormError message={t('invalidResetLink')} />;

  const err = (name: keyof ResetPasswordFormValues) => {
    const m = form.formState.errors[name]?.message;
    return m ? t(`policy.${m}`) : undefined;
  };

  return (
    <form
      className="space-y-4"
      onSubmit={form.handleSubmit(v =>
        mutate(
          { token, password: v.password },
          { onSuccess: () => router.replace('/login?changed=1') }
        )
      )}
    >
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
      <Field label={t('confirmPassword')} htmlFor="confirmPassword" error={err('confirmPassword')}>
        <Input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          {...form.register('confirmPassword')}
        />
      </Field>
      <FormError message={error ? apiError(error).message : null} />
      <Button type="submit" className="w-full" disabled={isPending}>
        {t('resetSubmit')}
      </Button>
    </form>
  );
}
