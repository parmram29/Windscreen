'use client';

import {
  format,
  loadBusNetwork,
  originTerminal,
  samePlace,
  type GtfsFiles,
} from '@windscreen/domain';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState, type CSSProperties } from 'react';
import { makeLeg } from '@/lib/journey';
import { summariseZones } from '@/lib/zones';
import { StopLine } from './stop-line';

/** The colour wall as an accordion: open a zone to see its routes, open a route to see its stops. */
export function ZonesExplorer({ files }: { files: GtfsFiles }) {
  const network = useMemo(() => loadBusNetwork(files), [files]);
  const zones = useMemo(() => summariseZones(network), [network]);
  const initial = useSearchParams().get('zone');
  const [openZone, setOpenZone] = useState<string | null>(
    initial !== null && network.zones.has(initial) ? initial : null,
  );
  const [openRoute, setOpenRoute] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const matches = (code: string, places: readonly string[]): boolean =>
    q === '' ||
    code.toLowerCase() === q ||
    places.some((p) => p.toLowerCase().includes(q) || samePlace(p, q));

  return (
    <div>
      <div className="mx-auto grid max-w-6xl gap-1 px-5 pb-8">
        <label htmlFor="route-filter" className="font-bold">
          Find a route by code or place
        </label>
        <input
          id="route-filter"
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          placeholder="5G or Calliste"
          className="max-w-xl border-b-[5px] border-ink bg-transparent py-2 text-xl font-bold outline-none placeholder:text-edge focus-visible:shadow-none"
        />
      </div>
      <ul>
        {zones.map(({ zone, routes }) => {
          const shown = routes.filter((r) =>
            matches(
              r.code,
              r.places.map((p) => p.name),
            ),
          );
          if (q !== '' && shown.length === 0) return null;
          const open = openZone === zone.id || (q !== '' && shown.length > 0);
          return (
            <li
              key={zone.id}
              className="band border-t border-[color-mix(in_srgb,var(--fg)_28%,transparent)] first:border-t-0"
              style={{ '--bg': zone.colourHex, '--fg': zone.textHex } as CSSProperties}
            >
              <h2>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => {
                    setOpenZone(openZone === zone.id ? null : zone.id);
                    setOpenRoute(null);
                  }}
                  className="mx-auto grid min-h-20 w-full max-w-6xl grid-cols-[4.5rem_1fr_auto] items-center gap-x-5 px-5 py-4 text-left md:grid-cols-[7rem_1fr_auto]"
                >
                  <span aria-hidden className="display text-5xl md:text-6xl">
                    {zone.id.replace(/^zone-/, '')}
                  </span>
                  <span className="text-xl font-bold">
                    {zone.name}, {zone.stickerColour.toLowerCase()} sticker
                  </span>
                  <span className="font-bold">
                    {String(shown.length)} {shown.length === 1 ? 'route' : 'routes'}
                  </span>
                </button>
              </h2>
              <div
                className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
              >
                <div className="overflow-hidden" inert={!open}>
                  <ul className="mx-auto max-w-6xl px-5 pb-6">
                    {shown.map((route) => {
                      const destination =
                        route.places.find((p) => p.role === 'destination')?.name ??
                        route.places.at(-1)?.name ??
                        '';
                      const origin = route.places.find((p) => p.role === 'origin')?.name ?? null;
                      const routeOpen = openRoute === route.id;
                      const leg = routeOpen
                        ? makeLeg(network, route, null, destination, {
                            date: network.faresEffectiveFrom,
                            isPublicHoliday: false,
                          })
                        : null;
                      const terminal = originTerminal(route, network.terminals);
                      return (
                        <li
                          key={route.id}
                          className="border-t border-[color-mix(in_srgb,var(--fg)_28%,transparent)]"
                        >
                          <button
                            type="button"
                            aria-expanded={routeOpen}
                            onClick={() => {
                              setOpenRoute(routeOpen ? null : route.id);
                            }}
                            className="grid min-h-16 w-full grid-cols-[4rem_1fr_auto] items-center gap-x-4 py-3 text-left md:grid-cols-[6rem_1fr_auto]"
                          >
                            <span className="display text-3xl md:text-4xl">{route.code}</span>
                            <span>
                              <span className="block font-bold">{route.longName}</span>
                              {terminal === null ? null : (
                                <span className="block text-sm">Leaves {terminal.name}</span>
                              )}
                            </span>
                            <span className="display tabular text-xl md:text-2xl">
                              {format(route.adultFare)}
                            </span>
                          </button>
                          {leg !== null && origin !== null ? (
                            <div className="animate-settle pb-5 pl-0 md:pl-[6.5rem]">
                              <StopLine stops={leg.stops} />
                              <p className="mt-3">
                                <Link
                                  href={`/?${new URLSearchParams({ from: origin, to: destination }).toString()}`}
                                  className="inline-flex min-h-11 items-center font-bold underline decoration-[3px] underline-offset-[6px]"
                                >
                                  Plan a trip from {origin} to {destination}
                                </Link>
                              </p>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {q !== '' &&
      zones.every(
        (z) =>
          !z.routes.some((r) =>
            matches(
              r.code,
              r.places.map((p) => p.name),
            ),
          ),
      ) ? (
        <p className="mx-auto max-w-6xl px-5 pt-6 text-lg">
          No route matches “{query.trim()}”. Try a town name or a route code such as 5G.
        </p>
      ) : null}
    </div>
  );
}
