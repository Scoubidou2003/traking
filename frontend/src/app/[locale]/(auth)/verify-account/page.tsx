'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { MailCheck } from 'lucide-react';
import { AuthCard, FormError } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/form-controls';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError } from '@/lib/logistics/format';

function VerifyContent() {
  const t = useTranslations('app.verify');
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const next = params.get('next');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <AuthCard title={t('title')} description={t('subtitle', { email: email || '…' })}>
      <MailCheck className="h-10 w-10 text-brand" />
      <form
        className="space-y-4"
        onSubmit={async e => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await logisticsApi.verifyEmailCode(email.trim(), code.trim());
            const q = new URLSearchParams({ verified: '1', ...(next && { next }) });
            router.replace(`/login?${q.toString()}`);
          } catch (err) {
            setError(apiError(err).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {!params.get('email') && (
          <Field label={t('email')} htmlFor="email">
            <Input
              id="email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
          </Field>
        )}
        <Field label={t('code')} htmlFor="code">
          <Input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            className="font-code h-14 text-center text-2xl tracking-[0.5em]"
            maxLength={8}
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
            required
            autoFocus
          />
        </Field>
        <FormError message={error} />
        {info && <p className="rounded-md bg-success/10 p-3 text-sm text-success">{info}</p>}
        <Button type="submit" className="w-full" disabled={busy || code.length < 4 || !email}>
          {t('submit')}
        </Button>
        <button
          type="button"
          className="w-full text-sm text-brand hover:underline"
          onClick={async () => {
            setError(null);
            try {
              await logisticsApi.resendVerification(email.trim());
              setInfo(t('resent'));
            } catch (err) {
              setError(apiError(err).message);
            }
          }}
        >
          {t('resend')}
        </button>
        <p className="text-center text-xs text-muted-foreground">
          <Link href="/login" className="hover:underline">
            {t('back')}
          </Link>
        </p>
      </form>
    </AuthCard>
  );
}

export default function VerifyAccountPage() {
  return (
    <Suspense>
      <VerifyContent />
    </Suspense>
  );
}
