'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/** Shippers and recipients are two views of the same address book. */
export function DirectoryTabs() {
  const t = useTranslations('app.nav');
  const pathname = usePathname();
  const tabs = [
    { href: '/dashboard/customers', label: t('customers') },
    { href: '/dashboard/recipients', label: t('recipients') },
  ];
  return (
    <div className="mb-4 flex gap-1 border-b" role="tablist">
      {tabs.map(tab => (
        <Link
          key={tab.href}
          href={tab.href}
          role="tab"
          aria-selected={pathname === tab.href}
          className={cn(
            '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
            pathname === tab.href
              ? 'border-brand text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
