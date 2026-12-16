import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export default function DriversLayout({ children }: { children: ReactNode }) {
  return <AppShell app="drive">{children}</AppShell>;
}
