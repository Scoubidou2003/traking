import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import Script from 'next/script';
import { PublicEnvScript } from 'next-runtime-env';
import '../globals.css';
import { ReactQueryProvider } from '@/providers/ReactQueryProvider';
import { AuthProvider } from '@/providers/AuthProvider';
import { ErrorBoundaryProvider } from '@/providers/ErrorBoundaryProvider';
import { Toaster } from '@/components/ui/toaster';
import { CookieConsent } from '@/components/consent/CookieConsent';
import { AudienceMeasurement } from '@/components/consent/AudienceMeasurement';
import { brand } from '@/config/brand';
import { pageMetadata, siteUrl } from '@/lib/seo';

const inter = Inter({ subsets: ['latin'] });

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  // The home page's metadata, which the other pages override with their own.
  const home = await pageMetadata('home', params);
  return {
    ...home,
    metadataBase: new URL(siteUrl()),
    title: {
      default: String((home.title as { absolute: string }).absolute),
      template: `%s · ${brand.name}`,
    },
    applicationName: brand.name,
    manifest: '/manifest.webmanifest',
    formatDetection: { telephone: false },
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
        {/* next/script so it also runs when a page (e.g. the 404) is rendered on the client. */}
        <Script id="theme" strategy="beforeInteractive">
          {themeScript}
        </Script>
      </head>
      <body className={inter.className}>
        <ReactQueryProvider>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <ErrorBoundaryProvider>
              <AuthProvider>
                {children}
                <Toaster />
                <CookieConsent />
                <AudienceMeasurement />
              </AuthProvider>
            </ErrorBoundaryProvider>
          </NextIntlClientProvider>
        </ReactQueryProvider>
      </body>
    </html>
  );
}
