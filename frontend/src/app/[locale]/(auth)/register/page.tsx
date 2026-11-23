'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import { ArrowRight, Mail, UserRound } from 'lucide-react';
import { AuthCard, AuthDivider, FormError } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { IconInput, PasswordInput } from '@/components/ui/password-input';
import { Field } from '@/components/ui/form-controls';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { passwordSchema } from '@/lib/validations/authValidations';
import { apiError } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';

const schema = z
  .object({
    firstName: z.string().trim().min(1, 'required').max(80),
    lastName: z.string().trim().min(1, 'required').max(80),
    email: z.string().email('email'),
    password: passwordSchema,
    confirmPassword: z.string(),
    accept: z.literal(true, { message: 'accept' }),
  })
  .refine(v => v.password === v.confirmPassword, {
    message: 'mismatch',
    path: ['confirmPassword'],
  });
type Values = z.infer<typeof schema>;

/** 0–5: one point per rule of the API password policy. */
function strength(pw: string) {
  return [
    pw.length >= 10,
    /[A-Z]/.test(pw),
    /[a-z]/.test(pw),
    /\d/.test(pw),
    /[^A-Za-z0-9]/.test(pw),
  ].filter(Boolean).length;
}

function StrengthMeter({ password }: { password: string }) {
  const t = useTranslations('app.register');
  const score = strength(password);
  if (!password) return null;
  const level = score <= 2 ? 'weak' : score <= 4 ? 'medium' : 'strong';
  const color = { weak: 'bg-destructive', medium: 'bg-warning', strong: 'bg-success' }[level];
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map(i => (
          <span
            key={i}
            className={cn(
              'h-1.5 flex-1 rounded-full bg-muted transition-colors duration-300',
              i < score && color
            )}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t(`strength.${level}`)}</p>
    </div>
  );
}

function RegisterContent() {
  const t = useTranslations('app.register');
  const tp = useTranslations('app.auth.policy');
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { password: '' } });
  const password = form.watch('password');
  const err = (k: keyof Values) => {
    const m = form.formState.errors[k]?.message;
    return m ? (m === 'accept' ? t('mustAccept') : tp(m)) : undefined;
  };

  const submit = async (v: Values) => {
    setError(null);
    try {
      await logisticsApi.register({
        email: v.email.trim().toLowerCase(),
        password: v.password,
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
      });
      const q = new URLSearchParams({ email: v.email.trim().toLowerCase(), ...(next && { next }) });
      router.push(`/verify-account?${q.toString()}`);
    } catch (e) {
      const info = apiError(e);
      setError(info.status === 409 ? t('emailTaken') : info.message);
    }
  };

  return (
    <AuthCard scene="register" title={t('title')} description={t('subtitle')}>
      <form className="space-y-4" onSubmit={form.handleSubmit(submit)} noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('firstName')} htmlFor="firstName" error={err('firstName')}>
            <IconInput
              icon={UserRound}
              id="firstName"
              className="h-11"
              autoComplete="given-name"
              {...form.register('firstName')}
            />
          </Field>
          <Field label={t('lastName')} htmlFor="lastName" error={err('lastName')}>
            <IconInput
              icon={UserRound}
              id="lastName"
              className="h-11"
              autoComplete="family-name"
              {...form.register('lastName')}
            />
          </Field>
        </div>
        <Field label={t('email')} htmlFor="email" error={err('email')}>
          <IconInput
            icon={Mail}
            id="email"
            type="email"
            className="h-11"
            placeholder="vous@exemple.fr"
            autoComplete="email"
            {...form.register('email')}
          />
        </Field>
        <Field label={t('password')} htmlFor="password" error={err('password')}>
          <PasswordInput
            id="password"
            className="h-11"
            autoComplete="new-password"
            {...form.register('password')}
          />
        </Field>
        <StrengthMeter password={password} />
        <Field
          label={t('confirmPassword')}
          htmlFor="confirmPassword"
          error={err('confirmPassword')}
        >
          <PasswordInput
            id="confirmPassword"
            className="h-11"
            autoComplete="new-password"
            {...form.register('confirmPassword')}
          />
        </Field>
        <Controller
          control={form.control}
          name="accept"
          render={({ field }) => (
            <div className="flex items-start gap-3">
              <Checkbox
                id="accept"
                checked={field.value === true}
                onCheckedChange={v => field.onChange(v === true ? true : undefined)}
                aria-invalid={!!form.formState.errors.accept}
                className="mt-0.5"
              />
              <Label htmlFor="accept" className="text-sm font-normal leading-snug">
                {t('acceptPrefix')}{' '}
                <Link href="/terms" className="text-brand hover:underline">
                  {t('terms')}
                </Link>{' '}
                {t('and')}{' '}
                <Link href="/privacy" className="text-brand hover:underline">
                  {t('privacy')}
                </Link>
              </Label>
            </div>
          )}
        />
        {err('accept') && <p className="text-xs text-destructive">{err('accept')}</p>}
        <FormError message={error} />
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full"
          disabled={form.formState.isSubmitting}
        >
          {t('submit')} <ArrowRight />
        </Button>
        <AuthDivider label={t('already')} />
        <Button asChild variant="outline" size="lg" className="h-11 w-full">
          <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}>
            {t('signIn')}
          </Link>
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {t('businessHint')}{' '}
          <Link href="/professionnels#contact" className="font-medium text-brand underline underline-offset-2">
            {t('businessLink')}
          </Link>
        </p>
      </form>
    </AuthCard>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterContent />
    </Suspense>
  );
}
