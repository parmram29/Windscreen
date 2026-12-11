'use client';

import { format } from '@windscreen/domain';
import { useId, useState, type CSSProperties } from 'react';
import { zoneLabel } from '@/lib/bus-search';
import type { Leg } from '@/lib/journey';
import { StopLine } from './stop-line';

/** Route codes run from one to four characters; the type shrinks so the longest still fits. */
function codeSize(length: number): string {
  if (length <= 2) return '2.75rem';
  if (length === 3) return '2.25rem';
  return '1.7rem';
}

/**
 * One bus. The route code sits on a slab in the bus's own sticker colour, flush to the edge like
 * the sticker on a windscreen. The rest of the row is plain paper.
 */
export function LegRow({ leg, delay = 0 }: { leg: Leg; delay?: number }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { zone, route, fare } = leg;
  const trip = leg.board === null ? `To ${leg.alight}` : `${leg.board} to ${leg.alight}`;

  return (
    <article
      aria-label={`Route ${route.code}, ${zoneLabel(zone)}, ${zone.stickerColour.toLowerCase()} sticker, ${format(fare.total)}`}
      className="animate-wipe border-t border-line"
      style={{ animationDelay: `${String(delay)}ms` } as CSSProperties}
    >
      <div className="mx-auto grid max-w-6xl grid-cols-[5.5rem_1fr] sm:grid-cols-[7rem_1fr_auto]">
        <div
          aria-hidden
          className="row-span-2 grid place-items-center content-center py-5 sm:row-span-1"
          style={{ backgroundColor: zone.colourHex, color: zone.textHex }}
        >
          <span className="code" style={{ fontSize: codeSize(route.code.length) }}>
            {route.code}
          </span>
        </div>
        <div className="grid content-center gap-0.5 px-4 py-4 sm:px-6">
          <h3 className="text-lg font-semibold sm:text-xl">{trip}</h3>
          <p className="text-muted">
            {route.longName}
            {leg.terminalName === null ? '' : `. Leaves ${leg.terminalName}`}
          </p>
          <p className="text-sm text-muted">
            Look for the {zone.stickerColour.toLowerCase()} {zoneLabel(zone)} sticker at the top
            left of the windscreen.
          </p>
        </div>
        <div className="px-4 pb-4 sm:px-6 sm:py-4 sm:text-right">
          <p className="display text-2xl">{format(fare.total)}</p>
          {fare.surcharge.cents > 0 ? (
            <p className="text-sm text-muted">
              includes {format(fare.surcharge)} Sunday or holiday charge
            </p>
          ) : null}
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 sm:pl-[8.5rem]">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="-ml-2 inline-flex min-h-11 items-center gap-2 px-2 font-semibold underline decoration-2 underline-offset-4"
        >
          {open ? 'Hide the stops' : `See the ${String(leg.stops.length)} stops`}
        </button>
      </div>
      <div
        id={panel}
        className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="mx-auto max-w-6xl px-4 pt-1 pb-6 sm:pl-[8.5rem]">
            <StopLine stops={leg.stops} zone={zone} />
            <p className="mt-3 max-w-[60ch] text-sm text-muted">
              We match buses by the towns on their route. Tell the driver where you get off.
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
