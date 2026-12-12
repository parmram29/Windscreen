'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './logo';
import { BusIcon, CarIcon, PersonIcon } from './nav-icons';

const TABS = [
  { href: '/taxi', label: 'Taxi', Icon: CarIcon, also: [] },
  { href: '/bus', label: 'Bus', Icon: BusIcon, also: [] },
  // Driver sign-up, document checks and staff review all live under the account.
  { href: '/account', label: 'Account', Icon: PersonIcon, also: ['/drivers', '/review'] },
] as const;

/**
 * On a phone the three places in the app are tabs along the bottom, within thumb reach and in the
 * same spot as in other apps. On a wide screen the same tabs sit along the top.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const current = (tab: (typeof TABS)[number]): boolean =>
    [tab.href, ...tab.also].some((path) => pathname === path || pathname.startsWith(`${path}/`));

  return (
    <>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-6 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-2">
        <Link href="/" className="flex items-center gap-3 text-ink" aria-label="Windscreen, home">
          <Logo className="h-8 w-11 shrink-0 sm:h-9 sm:w-12" />
          <span className="display text-xl sm:text-2xl">Windscreen</span>
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex gap-2">
            {TABS.map((tab) => (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={current(tab) ? 'page' : undefined}
                  className={`flex min-h-12 items-center gap-2 border-b-2 px-4 font-semibold ${current(tab) ? 'border-ink' : 'border-transparent text-muted hover:text-ink'}`}
                >
                  <tab.Icon />
                  {tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-salt/95 backdrop-blur pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-3">
          {TABS.map((tab) => (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={current(tab) ? 'page' : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-semibold ${current(tab) ? 'text-ink' : 'text-muted'}`}
              >
                <tab.Icon />
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
