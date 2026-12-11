import Link from 'next/link';

const LINKS = [
  { href: '/', label: 'Find a ride' },
  { href: '/routes', label: 'Bus routes' },
  { href: '/drivers', label: 'Drivers' },
] as const;

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-brand text-on-brand">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <span aria-hidden className="inline-block h-5 w-5 rounded-md bg-accent" />
          Windscreen
        </Link>
        <nav aria-label="Main">
          <ul className="flex gap-1">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium hover:bg-white/15"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
