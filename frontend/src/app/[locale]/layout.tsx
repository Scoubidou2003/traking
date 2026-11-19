import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { PublicEnvScript } from 'next-runtime-env';
import '../globals.css';
import { ReactQueryProvider } from '@/providers/ReactQueryProvider';
import { AuthProvider } from '@/providers/AuthProvider';
import { ErrorBoundaryProvider } from '@/providers/ErrorBoundaryProvider';
import { Toaster } from '@/components/ui/toaster';
import { brand, brandTagline } from '@/config/brand';

const inter = Inter({ subsets: ['latin'] });

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: { default: brand.name, template: `%s · ${brand.name}` },
    description: brandTagline(locale),
    applicationName: brand.name,
    manifest: '/manifest.webmanifest',
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#162a45' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1220' },
  ],
};

export function generateStaticParams() {
  return [{ locale: 'fr' }, { locale: 'en' }];
}

/** Applies the saved theme before first paint (no flash of the wrong theme). */
const themeScript = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/*
          Serialises every NEXT_PUBLIC_* variable into window.__ENV before any
          app code runs, so @/lib/env reads deployment-time values instead of
          values baked in at build time. Read via getPublicEnv(), not process.env.
        */}
        <PublicEnvScript disableNextScript />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={inter.className}>
        <ReactQueryProvider>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <ErrorBoundaryProvider>
              <AuthProvider>
                {children}
                <Toaster />
              </AuthProvider>
            </ErrorBoundaryProvider>
          </NextIntlClientProvider>
        </ReactQueryProvider>
      </body>
    </html>
  );
}
