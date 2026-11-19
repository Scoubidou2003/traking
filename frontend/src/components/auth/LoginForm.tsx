'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { IconInput, PasswordInput } from '@/components/ui/password-input';
import { ArrowRight, KeyRound, Mail } from 'lucide-react';
import { Field } from '@/components/ui/form-controls';
import { AuthDivider, FormError } from '@/components/auth/AuthCard';
import { useLogin } from '@/hooks/auth/useLogin';
import { apiError } from '@/lib/logistics/format';

export function LoginForm() {
  const t = useTranslations('app.auth');
  const { login, mfa } = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const challenge = login.data?.kind === 'mfa' ? login.data.challenge : null;

  const errorOf = (err: unknown) => {
    if (!err) return null;
    const info = apiError(err);
    if (info.isNetwork) return t('networkError');
    if (info.status === 429) return t('tooManyAttempts');
    return info.message;
  };

  if (challenge) {
    return (
      <form
        className="space-y-4"
        onSubmit={e => {
          e.preventDefault();
          mfa.mutate({ mfaToken: challenge.mfaToken, code: code.trim() });
        }}
      >
        <p className="text-sm text-muted-foreground">
          {challenge.mfaMethod === 'TOTP' ? t('mfaTotp') : t('mfaEmail')}
        </p>
        <Field label={t('mfaCode')} htmlFor="code">
          <IconInput
            icon={KeyRound}
            id="code"
            className="h-11 font-code tracking-widest"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={e => setCode(e.target.value)}
            required
            autoFocus
          />
        </Field>
        <FormError message={errorOf(mfa.error)} />
        <Button type="submit" size="lg" className="h-11 w-full" disabled={mfa.isPending}>
          {mfa.isPending ? t('verifying') : t('verify')}
        </Button>
      </form>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault();
        login.mutate({ email: email.trim(), password });
      }}
    >
      <Field label={t('email')} htmlFor="email">
        <IconInput
          icon={Mail}
          id="email"
          type="email"
          className="h-11"
          placeholder="vous@exemple.fr"
          autoComplete="username"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
          disabled={login.isPending}
        />
      </Field>
      <Field label={t('password')} htmlFor="password">
        <PasswordInput
          id="password"
          className="h-11"
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          required
          disabled={login.isPending}
        />
      </Field>
      <div className="-mt-2 text-right">
        <Link href="/forgot-password" className="text-sm text-brand hover:underline">
          {t('forgotPassword')}
        </Link>
      </div>
      <FormError message={errorOf(login.error)} />
      <Button type="submit" size="lg" className="h-11 w-full" disabled={login.isPending}>
        {login.isPending ? t('signingIn') : t('signIn')}
        {!login.isPending && <ArrowRight />}
      </Button>
      {login.error != null && apiError(login.error).status === 401 && (
        <p className="text-center text-xs text-muted-foreground">
          {t('notVerified')}{' '}
          <Link
            href={`/verify-account?email=${encodeURIComponent(email.trim())}`}
            className="text-brand hover:underline"
          >
            {t('verifyNow')}
          </Link>
        </p>
      )}
      <AuthDivider label={t('noAccount')} />
      <Button asChild variant="outline" size="lg" className="h-11 w-full">
        <Link href="/register">{t('createAccount')}</Link>
      </Button>
    </form>
  );
}
