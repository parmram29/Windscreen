import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export default function TaxiLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell app="taxi" fullHeight>
      {children}
    </AppShell>
  );
}
