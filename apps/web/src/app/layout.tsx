import type { Metadata, Viewport } from 'next';
import { Schibsted_Grotesk } from 'next/font/google';
import { RegisterServiceWorker } from '@/components/register-sw';
import './globals.css';

// One family for everything. Schibsted Grotesk is clear at small sizes and has enough character
// at large ones that headlines do not need a second face.
const grotesk = Schibsted_Grotesk({
  subsets: ['latin'],
  variable: '--font-grotesk',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Windscreen', template: '%s | Windscreen' },
  description:
    'Taxis and zone buses for Grenada, as separate apps. Taxi drivers keep the whole fare.',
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
    <html lang="en-GD" className={`${grotesk.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-ink focus:px-4 focus:py-2 focus:text-salt"
        >
          Skip to content
        </a>
        <RegisterServiceWorker />
        {children}
      </body>
    </html>
  );
}
