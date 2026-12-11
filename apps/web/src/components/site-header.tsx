import Link from 'next/link';

const NAV = [
  { href: '/', label: 'Search' },
  { href: '/zones', label: 'Zones and fares' },
] as const;

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-xl items-baseline justify-between gap-4 px-4 pt-5 pb-3">
      <Link href="/" className="condensed text-2xl font-black tracking-tight text-forest">
        Windscreen
      </Link>
      <nav aria-label="Main">
        <ul className="flex gap-4 text-base">
          {NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="underline-offset-4 hover:underline">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
