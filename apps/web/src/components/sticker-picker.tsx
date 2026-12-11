'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ZoneSummary } from '@/lib/zones';

/**
 * The twelve zone stickers, drawn small like the real thing. Choose one to see which places its
 * buses go to. The colour and its text colour come from the bus data.
 */
export function StickerPicker({ zones }: { zones: readonly ZoneSummary[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const current = zones.find((z) => z.zone.id === picked);

  return (
    <div className="grid gap-4">
      <div role="group" aria-label="Zone stickers" className="flex flex-wrap gap-2">
        {zones.map(({ zone }) => (
          <button
            key={zone.id}
            type="button"
            aria-pressed={picked === zone.id}
            aria-label={`${zone.name}, ${zone.stickerColour.toLowerCase()} sticker`}
            onClick={() => {
              setPicked(picked === zone.id ? null : zone.id);
            }}
            className={`code grid size-14 place-items-center rounded-[4px] text-xl shadow-[0_0_0_1px_var(--color-edge)] transition-transform ${picked === zone.id ? '-translate-y-1 shadow-[0_0_0_2px_var(--color-ink)]' : 'hover:-translate-y-0.5'}`}
            style={{ backgroundColor: zone.colourHex, color: zone.textHex }}
          >
            {zone.id.replace(/^zone-/, '')}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="min-h-24">
        {current === undefined ? (
          <p className="max-w-[48ch] text-muted">
            Every bus carries one of these at the top left of its windscreen. Choose yours to see
            where those buses go.
          </p>
        ) : (
          <div className="animate-settle grid max-w-[60ch] gap-1">
            <p className="text-lg font-semibold">
              {current.zone.name}, {current.zone.stickerColour.toLowerCase()}
            </p>
            <p>{current.places.slice(0, 8).join(', ')}</p>
            <p className="text-muted">
              {String(current.routes.length)} {current.routes.length === 1 ? 'route' : 'routes'}.{' '}
              <Link
                href={`/zones?zone=${current.zone.id}`}
                className="font-semibold text-ink underline underline-offset-4"
              >
                See the routes and fares
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
