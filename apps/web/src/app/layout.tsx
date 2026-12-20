import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/700.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { LangProvider } from '@/components/lang';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = {
  title: { default: 'Pala · Tonight’s frost risk', template: '%s · Pala' },
  description: 'Field-level frost alert for potato farmers: the night’s cooling curve, a cited Hindi voice alert, and honest evidence.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0a0e17',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="hi">
      <head>
        {/* Display, body and serif faces shared with the landing site; Devanagari stays self-hosted. */}
        <link rel="preconnect" href="https://api.fontshare.com" crossOrigin="" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* One family per request: a combined Fontshare request can drop one of the two. */}
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=clash-display@500,600,700&display=swap" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600,700&display=swap" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rozha+One&display=swap" />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-[var(--accent-ink)]">
          Skip to content
        </a>
        <LangProvider>
          <SiteHeader />
          <main id="main" className="mx-auto max-w-[90rem] px-4 pt-6 sm:px-6">
            {children}
          </main>
          <SiteFooter />
        </LangProvider>
      </body>
    </html>
  );
}
