'use client';

import { useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Languages, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations('app.common');
  const next = locale === 'fr' ? 'en' : 'fr';
  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      aria-label={t('switchLanguage')}
      onClick={() => {
        document.cookie = `NEXT_LOCALE=${next}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
    >
      <Languages /> {next.toUpperCase()}
    </Button>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations('app.common');
  // The theme lives on <html class="dark"> (set before paint by the layout script).
  const dark = useSyncExternalStore(
    cb => {
      const observer = new MutationObserver(cb);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      return () => observer.disconnect();
    },
    () => document.documentElement.classList.contains('dark'),
    () => false
  );
  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      aria-label={t('toggleTheme')}
      onClick={() => {
        const value = !dark;
        document.documentElement.classList.toggle('dark', value);
        try {
          localStorage.setItem('theme', value ? 'dark' : 'light');
        } catch {
          // Private mode: the choice simply lasts for this page.
        }
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
