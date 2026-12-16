import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export default function BusLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell
      app="bus"
      footer={
        <div className="mx-auto grid max-w-6xl gap-2 px-5 py-8">
          <p className="max-w-[64ch]">
            Routes and fares follow the Grenada Transport Commission schedule from 1 January 2027.
            Windscreen has no live bus tracking, so it never shows arrival times.
          </p>
          <p>
            Map and road data ©{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              className="underline underline-offset-4"
            >
              OpenStreetMap contributors
            </a>
            .
          </p>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
