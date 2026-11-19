'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { LogOut, Package, PackagePlus, UserRound } from 'lucide-react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PublicLayout } from '@/components/app/PublicLayout';
import { useAuthStore } from '@/stores/auth.store';
import { useLogout } from '@/hooks/auth/useLogout';
import { fullName } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';

/** Customer space: shares the public site's chrome, with its own sub-navigation. */
export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('app.customerSpace');
  const pathname = usePathname();
  const { user } = useAuthStore();
  const { mutate: logout } = useLogout();
  const tabs = [
    { href: '/compte', label: t('myShipments'), icon: Package },
    { href: '/envoyer', label: t('newShipment'), icon: PackagePlus },
    { href: '/compte/profil', label: t('profile'), icon: UserRound },
  ];
  return (
    <ProtectedRoute space="customer">
      <PublicLayout>
        <div className="border-b bg-card">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5">
            <div>
              <p className="text-sm text-muted-foreground">{t('hello')}</p>
              <p className="text-xl font-semibold">{user ? fullName(user) : ''}</p>
            </div>
            <nav className="flex flex-wrap gap-1">
              {tabs.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    pathname === href
                      ? 'bg-accent text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  <Icon className="h-4 w-4" /> {label}
                </Link>
              ))}
              <button
                onClick={() => logout()}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted"
              >
                <LogOut className="h-4 w-4" /> {t('signOut')}
              </button>
            </nav>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 py-8">{children}</div>
      </PublicLayout>
    </ProtectedRoute>
  );
}
