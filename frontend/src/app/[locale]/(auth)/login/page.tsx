'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AuthCard } from '@/components/auth/AuthCard';
import { LoginForm } from '@/components/auth/LoginForm';
import { useAuthStore } from '@/stores/auth.store';
import { homePathFor } from '@/lib/logistics/access';
import { safeNext } from '@/lib/auth/safeNext';

function LoginContent() {
  const t = useTranslations('app.auth');
  const router = useRouter();
  const params = useSearchParams();
  const { user, isAuthReady } = useAuthStore();

  // Already signed in (e.g. back button): go straight to the right space.
  useEffect(() => {
    if (!isAuthReady || !user) return;
    const safe = safeNext(params.get('next'));
    router.replace(user.mustChangePassword || !safe ? homePathFor(user) : safe);
  }, [isAuthReady, user, router, params]);

  return (
    <AuthCard title={t('signInTitle')} description={t('signInDescription')}>
      {params.get('verified') && (
        <p className="rounded-md bg-success/10 p-3 text-sm text-success">
          {t('emailVerifiedSignIn')}
        </p>
      )}
      {params.get('changed') && (
        <p className="rounded-md bg-success/10 p-3 text-sm text-success">
          {t('passwordChangedSignIn')}
        </p>
      )}
      <LoginForm />
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}
