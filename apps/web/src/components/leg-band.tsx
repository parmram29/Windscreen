'use client';

import { format } from '@windscreen/domain';
import { useId, useState, type CSSProperties } from 'react';
import { zoneLabel } from '@/lib/bus-search';
import type { Leg } from '@/lib/journey';
import { StopLine } from './stop-line';

/** Route codes run from one to four characters; the type shrinks so the longest still fits. */
function codeSize(length: number): string {
  if (length <= 2) return 'clamp(4.5rem, 19vw, 8.5rem)';
  if (length === 3) return 'clamp(3.75rem, 15vw, 6.5rem)';
  return 'clamp(3rem, 11.5vw, 5rem)';
}

/** One bus as a full-width band in its own zone colours: the screen looks like the bus. */
export function LegBand({ leg, delay = 0 }: { leg: Leg; delay?: number }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { zone, route, fare } = leg;
  const style = {
    '--bg': zone.colourHex,
    '--fg': zone.textHex,
    animationDelay: `${String(delay)}ms`,
  } as CSSProperties;
  const trip = leg.board === null ? `to ${leg.alight}` : `${leg.board} to ${leg.alight}`;

  return (
    <article
      aria-label={`Route ${route.code}, ${zoneLabel(zone)}, ${zone.stickerColour.toLowerCase()} sticker, ${format(fare.total)}`}
      className="band animate-wipe border-t border-[color-mix(in_srgb,var(--fg)_28%,transparent)] first:border-t-0"
      style={style}
    >
      <div className="mx-auto grid max-w-6xl items-center gap-x-10 gap-y-3 px-5 pt-7 pb-5 lg:grid-cols-[17rem_1fr_auto]">
        <p
          aria-hidden
          className="display leading-[0.85]"
          style={{ fontSize: codeSize(route.code.length) }}
        >
          {route.code}
        </p>
        <div className="grid gap-1">
          <h3 className="text-xl font-bold md:text-2xl">{trip}</h3>
          <p className="max-w-[52ch] opacity-90">
            {route.longName}
            {leg.terminalName === null
              ? '. Flag it at the roadside.'
              : `. Leaves ${leg.terminalName}.`}
          </p>
          <p className="text-sm opacity-90">
            {zoneLabel(zone)}, {zone.stickerColour.toLowerCase()} sticker at the top left of the
            windscreen.
          </p>
        </div>
        <div className="lg:text-right">
          <p className="display tabular text-[clamp(2.25rem,8vw,3.5rem)]">{format(fare.total)}</p>
          {fare.surcharge.cents > 0 ? (
            <p className="text-sm opacity-90">
              Includes {format(fare.surcharge)} for Sundays and holidays
            </p>
          ) : null}
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="-ml-3 inline-flex min-h-12 items-center gap-2 px-3 font-bold underline decoration-[3px] underline-offset-[6px]"
        >
          {open ? 'Hide the stops' : `See the ${String(leg.stops.length)} stops`}
        </button>
      </div>
      <div
        id={panel}
        className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="mx-auto max-w-6xl px-5 pt-2 pb-8">
            <StopLine stops={leg.stops} />
            <p className="mt-4 max-w-[60ch] text-sm opacity-90">
              We match buses by the towns on their route. Tell the driver where you get off.
            </p>
          </div>
        </div>
      </div>
      <div className="h-2" />
    </article>
  );
}
