import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { ZoneSummary } from '@/lib/zones';

/** All twelve zones as colour stripes. Each links to that zone's routes. */
export function ZoneWall({ zones }: { zones: readonly ZoneSummary[] }) {
  return (
    <ul>
      {zones.map(({ zone, routes, places }) => (
        <li
          key={zone.id}
          className="band border-t border-[color-mix(in_srgb,var(--fg)_28%,transparent)] first:border-t-0"
          style={{ '--bg': zone.colourHex, '--fg': zone.textHex } as CSSProperties}
        >
          <Link
            href={`/zones?zone=${zone.id}`}
            className="mx-auto grid min-h-20 max-w-6xl grid-cols-[4.5rem_1fr_auto] items-center gap-x-5 px-5 py-4 md:grid-cols-[7rem_1fr_auto]"
          >
            <span aria-hidden className="display text-5xl md:text-6xl">
              {zone.id.replace(/^zone-/, '')}
            </span>
            <span className="grid gap-0.5">
              <span className="text-xl font-bold">
                {zone.name}, {zone.stickerColour.toLowerCase()}
              </span>
              <span className="max-w-[56ch]">{places.slice(0, 5).join(', ')}</span>
            </span>
            <span className="text-right font-bold">
              {String(routes.length)} {routes.length === 1 ? 'route' : 'routes'}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
