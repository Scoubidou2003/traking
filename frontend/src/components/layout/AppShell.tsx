'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  BarChart3,
  Building2,
  ClipboardList,
  Contact,
  Gauge,
  History,
  Inbox,
  LogOut,
  Map,
  Menu,
  Navigation,
  Package,
  ScanLine,
  ScrollText,
  Search,
  Settings,
  Truck,
  UserRound,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { LanguageSwitch, ThemeToggle } from '@/components/app/Preferences';
import { useLogout } from '@/hooks/auth/useLogout';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm, type PermName, type Space } from '@/lib/logistics/access';
import { fullName } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';

type NavItem = {
  key: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  perm?: PermName;
};

const NAV: Record<Exclude<Space, 'customer'>, NavItem[]> = {
  organization: [
    { key: 'dispatch', href: '/dashboard/dispatch', icon: Navigation, perm: Perm.TOURS_MANAGE },
    { key: 'overview', href: '/dashboard', icon: Gauge, perm: Perm.DASHBOARD_READ },
    { key: 'shipments', href: '/dashboard/shipments', icon: Package, perm: Perm.SHIPMENTS_READ },
    { key: 'tours', href: '/dashboard/tours', icon: ClipboardList, perm: Perm.TOURS_READ },
    { key: 'map', href: '/dashboard/map', icon: Map, perm: Perm.LOCATIONS_READ },
    { key: 'scan', href: '/dashboard/scan', icon: ScanLine, perm: Perm.SHIPMENTS_TRANSITION },
    { key: 'requests', href: '/dashboard/requests', icon: Inbox, perm: Perm.REQUESTS_MANAGE },
    { key: 'couriers', href: '/dashboard/couriers', icon: Truck, perm: Perm.COURIERS_READ },
    { key: 'agencies', href: '/dashboard/agencies', icon: Warehouse, perm: Perm.AGENCIES_READ },
    { key: 'customers', href: '/dashboard/customers', icon: Contact, perm: Perm.CUSTOMERS_READ },
    { key: 'reports', href: '/dashboard/reports', icon: BarChart3, perm: Perm.DASHBOARD_READ },
    { key: 'users', href: '/dashboard/users', icon: Users, perm: Perm.MEMBERS_READ },
    { key: 'audit', href: '/dashboard/audit', icon: ScrollText, perm: Perm.AUDIT_READ },
    { key: 'settings', href: '/dashboard/settings', icon: Settings, perm: Perm.ORG_READ },
  ],
  platform: [
    { key: 'platformHome', href: '/platform', icon: Gauge },
    { key: 'organizations', href: '/platform/organizations', icon: Building2 },
    { key: 'requests', href: '/platform/requests', icon: Inbox },
    { key: 'audit', href: '/platform/audit', icon: ScrollText, perm: Perm.AUDIT_READ },
  ],
  courier: [
    { key: 'courierHome', href: '/courier', icon: Gauge },
    { key: 'missions', href: '/courier/missions', icon: Package },
    { key: 'scan', href: '/courier/scan', icon: ScanLine },
    { key: 'history', href: '/courier/history', icon: History },
    { key: 'account', href: '/courier/settings', icon: UserRound },
  ],
};

function isActive(pathname: string, href: string, root: string) {
  return href === root ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  space,
  title,
  children,
}: {
  space: Exclude<Space, 'courier' | 'customer'>;
  title?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations('app.nav');
  const tc = useTranslations('app.common');
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuthStore();
  const { mutate: logout } = useLogout();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = space === 'platform' ? '/platform' : '/dashboard';
  const items = NAV[space].filter(i => !i.perm || can(user, i.perm));

  const nav = (
    <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label={tc('mainNavigation')}>
      {items.map(item => {
        const Icon = item.icon;
        const active = isActive(pathname, item.href, root);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full w-64 flex-col border-r bg-card">
      <div className="flex h-14 items-center justify-between border-b px-4">
        <Link href={root} aria-label={t('home')}>
          <Logo />
        </Link>
        <button
          className="rounded-md p-1 lg:hidden"
          onClick={() => setOpen(false)}
          aria-label={tc('close')}
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      {title && (
        <div className="border-b px-4 py-2.5 text-xs">
          <p className="text-muted-foreground">
            {space === 'platform' ? t('platformConsole') : t('workspace')}
          </p>
          <p className="truncate font-medium">{title}</p>
        </div>
      )}
      {nav}
      <div className="border-t p-3">
        <div className="mb-2 px-3 text-xs">
          <p className="truncate font-medium">{user ? fullName(user) : ''}</p>
          {user && fullName(user) !== user.email && (
            <p className="truncate text-muted-foreground">{user.email}</p>
          )}
        </div>
        <button
          onClick={() => logout()}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LogOut className="h-4 w-4" /> {tc('signOut')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden lg:flex">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-card px-3 sm:px-5">
          <button
            className="rounded-md p-2 lg:hidden"
            onClick={() => setOpen(true)}
            aria-label={tc('openMenu')}
          >
            <Menu className="h-5 w-5" />
          </button>
          {space === 'organization' && can(user, Perm.SHIPMENTS_READ) ? (
            <form
              role="search"
              className="relative max-w-sm flex-1"
              onSubmit={e => {
                e.preventDefault();
                const q = query.trim();
                if (q) router.push(`/dashboard/shipments?search=${encodeURIComponent(q)}`);
              }}
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={tc('searchShipments')}
                aria-label={tc('searchShipments')}
                className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </form>
          ) : (
            <div className="flex-1" />
          )}
          <div className="ml-auto flex items-center gap-1">
            <LanguageSwitch />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

/** Bottom tab bar for the courier app (thumb-reachable, large targets). */
export function CourierTabBar() {
  const t = useTranslations('app.nav');
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)]"
      aria-label={t('courierNavigation')}
    >
      {NAV.courier.map(item => {
        const Icon = item.icon;
        const active = isActive(pathname, item.href, '/courier');
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
              active ? 'text-brand' : 'text-muted-foreground'
            )}
          >
            <Icon className="h-5 w-5" />
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
