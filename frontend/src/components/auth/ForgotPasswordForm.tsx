'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/form-controls';
import { FormError } from '@/components/auth/AuthCard';
import { useForgotPassword } from '@/hooks/auth/useForgotPassword';
import {
  forgotPasswordSchema,
  type ForgotPasswordFormValues,
} from '@/lib/validations/authValidations';
import { apiError } from '@/lib/logistics/format';

export function ForgotPasswordForm() {
  const t = useTranslations('app.auth');
  const { mutate, isPending, isSuccess, error } = useForgotPassword();
  const form = useForm<ForgotPasswordFormValues>({ resolver: zodResolver(forgotPasswordSchema) });

  if (isSuccess) {
    // Same answer whether or not the account exists (no enumeration).
    return (
      <div className="space-y-4">
        <p className="rounded-md bg-success/10 p-3 text-sm text-success">{t('resetSent')}</p>
        <Link href="/login" className="text-sm text-brand hover:underline">
          ← {t('backToSignIn')}
        </Link>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={form.handleSubmit(v => mutate(v.email))}>
      <Field
        label={t('email')}
        htmlFor="email"
        error={form.formState.errors.email ? t('policy.email') : undefined}
      >
        <Input id="email" type="email" autoComplete="email" {...form.register('email')} />
      </Field>
      <FormError message={error ? apiError(error).message : null} />
      <Button type="submit" className="w-full" disabled={isPending}>
        {t('sendResetLink')}
      </Button>
      <Link href="/login" className="block text-center text-sm text-brand hover:underline">
        ← {t('backToSignIn')}
      </Link>
    </form>
  );
}
