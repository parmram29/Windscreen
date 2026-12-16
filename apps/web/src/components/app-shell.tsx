'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from './logo';
import { BusIcon, CarIcon, PersonIcon, SearchIcon, WheelIcon } from './nav-icons';

type Tab = { href: string; label: string; Icon: () => ReactNode; also?: readonly string[] };

/**
 * Windscreen is three apps that share one account: Taxi (riders), Bus (the zone-bus guide) and
 * Drive (taxi drivers). Each has its own name, its own tabs and its own home. They never show each
 * other's content; the only things they share are the account and the logo.
 */
const APPS = {
  taxi: {
    name: 'Taxi',
    home: '/taxi',
    tabs: [
      { href: '/taxi', label: 'Ride', Icon: CarIcon },
      { href: '/account', label: 'Account', Icon: PersonIcon },
    ],
  },
  bus: {
    name: 'Bus',
    home: '/bus',
    tabs: [
      { href: '/bus', label: 'Find a bus', Icon: SearchIcon },
      { href: '/bus/routes', label: 'All routes', Icon: BusIcon },
    ],
  },
  drive: {
    name: 'Drive',
    home: '/drive',
    tabs: [
      { href: '/drive', label: 'Drive', Icon: WheelIcon },
      { href: '/drive/verify', label: 'Verify', Icon: PersonIcon, also: ['/drivers'] },
      { href: '/account', label: 'Account', Icon: PersonIcon },
    ],
  },
  plain: {
    name: 'Account',
    home: '/account',
    tabs: [
      { href: '/taxi', label: 'Taxi', Icon: CarIcon },
      { href: '/bus', label: 'Bus', Icon: BusIcon },
      { href: '/drive', label: 'Drive', Icon: WheelIcon },
    ],
  },
} satisfies Record<string, { name: string; home: string; tabs: readonly Tab[] }>;

export type AppName = keyof typeof APPS;

export function AppShell({
  app,
  fullHeight = false,
  footer,
  children,
}: {
  app: AppName;
  /** The taxi app is a map that fills the screen. The others scroll like a page. */
  fullHeight?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { name, home, tabs } = APPS[app] as { name: string; home: string; tabs: readonly Tab[] };
  const current = (tab: Tab): boolean =>
    pathname === tab.href ||
    (tab.href !== home && pathname.startsWith(`${tab.href}/`)) ||
    (tab.also ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`));

  return (
    <div className={fullHeight ? 'flex h-dvh flex-col overflow-hidden' : 'flex min-h-dvh flex-col'}>
      <header className="flex items-center justify-between gap-4 border-b border-line bg-salt px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:px-6">
        <Link
          href={home}
          className="flex items-center gap-3 text-ink"
          aria-label={`Windscreen ${name}, home`}
        >
          <Logo className="h-7 w-10 shrink-0" />
          <span className="display text-xl">
            Windscreen <span className="text-muted">{name}</span>
          </span>
        </Link>
        <nav aria-label={`${name} sections`} className="hidden sm:block">
          <ul className="flex gap-1">
            {tabs.map((tab) => (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={current(tab) ? 'page' : undefined}
                  className={`flex min-h-11 items-center gap-2 border-b-2 px-3 font-semibold ${current(tab) ? 'border-ink' : 'border-transparent text-muted hover:text-ink'}`}
                >
                  {tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main
        id="main"
        className={
          fullHeight ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-1 flex-col pb-20 sm:pb-0'
        }
      >
        {children}
      </main>

      {footer === undefined ? null : (
        <footer className="border-t border-line text-sm text-muted">{footer}</footer>
      )}

      {/* On a phone the app's sections are tabs along the bottom, within thumb reach. */}
      <nav
        aria-label={`${name} sections`}
        className="z-40 border-t border-line bg-salt pb-[env(safe-area-inset-bottom)] sm:hidden"
        style={fullHeight ? undefined : { position: 'fixed', insetInline: 0, bottom: 0 }}
      >
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${String(tabs.length)}, 1fr)` }}>
          {tabs.map((tab) => (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={current(tab) ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm font-semibold ${current(tab) ? 'text-ink' : 'text-muted'}`}
              >
                <tab.Icon />
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
