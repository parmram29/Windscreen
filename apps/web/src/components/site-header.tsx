'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './logo';
import { BusIcon, SearchIcon, WheelIcon } from './nav-icons';

const TABS = [
  { href: '/', label: 'Find a ride', Icon: SearchIcon },
  { href: '/zones', label: 'Bus routes', Icon: BusIcon },
  { href: '/drivers', label: 'For drivers', Icon: WheelIcon },
] as const;

/**
 * On a phone the three places in the app are tabs along the bottom, within thumb reach and in the
 * same spot as in other apps. On a wide screen the same tabs sit along the top.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const current = (href: string): boolean =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  return (
    <>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-6 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-2">
        <Link href="/" className="flex items-center gap-3 text-ink" aria-label="Windscreen, home">
          <Logo className="h-8 w-11 shrink-0 sm:h-9 sm:w-12" />
          <span className="display text-xl sm:text-2xl">Windscreen</span>
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex gap-2">
            {TABS.map(({ href, label, Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current(href) ? 'page' : undefined}
                  className={`flex min-h-12 items-center gap-2 border-b-2 px-4 font-semibold ${current(href) ? 'border-ink' : 'border-transparent text-muted hover:text-ink'}`}
                >
                  <Icon />
                  {label}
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
          {TABS.map(({ href, label, Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={current(href) ? 'page' : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-semibold ${current(href) ? 'text-ink' : 'text-muted'}`}
              >
                <Icon />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
