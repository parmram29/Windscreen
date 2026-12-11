import type { Metadata, Viewport } from 'next';
import { Anybody, Atkinson_Hyperlegible } from 'next/font/google';
import { RegisterServiceWorker } from '@/components/register-sw';
import { SiteHeader } from '@/components/site-header';
import './globals.css';

// Anybody has a width axis, so one file gives the wide livery style and a narrow style.
const anybody = Anybody({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-anybody',
  display: 'swap',
});

// Designed by the Braille Institute for low vision, which suits reading a phone in bright sun.
const atkinson = Atkinson_Hyperlegible({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-atkinson',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Windscreen', template: '%s | Windscreen' },
  description: "Grenada's zone buses and zero-commission taxis in one search.",
  applicationName: 'Windscreen',
  // iOS: lets "Add to Home Screen" open it full screen, with its own name and icon.
  appleWebApp: { capable: true, title: 'Windscreen', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Draw under the notch and home bar on phones; the layout pads for them with env(safe-area-*).
  viewportFit: 'cover',
  themeColor: '#0d2538',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en-GD" className={`${anybody.variable} ${atkinson.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-ink focus:px-4 focus:py-2 focus:text-salt"
        >
          Skip to content
        </a>
        <RegisterServiceWorker />
        <SiteHeader />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <footer className="bg-ink pb-24 text-sm text-salt/85 lg:pb-0">
          <div className="mx-auto grid max-w-6xl gap-2 px-5 py-8">
            <p className="max-w-[64ch]">
              Routes and fares follow the Grenada Transport Commission schedule from 1 January 2027.
              Windscreen has no live bus tracking, so it never shows arrival times.
            </p>
            <p>Taxi drivers keep the whole fare. Windscreen’s commission is EC$0.00.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
