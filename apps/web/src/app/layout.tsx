import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import { SiteHeader } from '@/components/site-header';
import './globals.css';

// One variable family; the width axis gives the condensed style used for codes and fares.
const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-archivo',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Windscreen', template: '%s | Windscreen' },
  description: "Grenada's zone buses and zero-commission taxis in one search.",
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b3d2e',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en-GD" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-field focus:bg-forest focus:px-4 focus:py-2 focus:text-on-forest"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-16">
          {children}
        </main>
      </body>
    </html>
  );
}
