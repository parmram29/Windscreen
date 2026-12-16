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
import { useMemo, useState } from 'react';
import { makeLeg } from '@/lib/journey';
import { summariseZones } from '@/lib/zones';
import { StopLine } from './stop-line';

/** The zones as an accordion: open a zone to see its routes, open a route to see its stops. */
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
      <div className="mx-auto grid max-w-6xl gap-1 px-5 pb-6">
        <label htmlFor="route-filter" className="text-sm font-semibold text-muted">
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
          className="min-h-14 max-w-xl border-b border-edge bg-transparent py-2 text-2xl font-medium outline-none placeholder:text-edge focus:border-ink focus:shadow-[0_1px_0_0_var(--color-ink)] focus-visible:shadow-[0_1px_0_0_var(--color-ink)]"
        />
      </div>
      <ul className="border-b border-line">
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
            <li key={zone.id} className="border-t border-line">
              <h2>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => {
                    setOpenZone(openZone === zone.id ? null : zone.id);
                    setOpenRoute(null);
                  }}
                  className="mx-auto grid min-h-16 w-full max-w-6xl grid-cols-[4.5rem_1fr_auto] items-stretch text-left sm:grid-cols-[6rem_1fr_auto]"
                >
                  <span
                    aria-hidden
                    className="code grid place-items-center text-3xl"
                    style={{ backgroundColor: zone.colourHex, color: zone.textHex }}
                  >
                    {zone.id.replace(/^zone-/, '')}
                  </span>
                  <span className="grid content-center px-4 py-3 sm:px-6">
                    <span className="text-lg font-semibold">{zone.name}</span>
                    <span className="text-sm text-muted">{zone.stickerColour} sticker</span>
                  </span>
                  <span className="flex items-center gap-3 pr-5 text-muted">
                    {String(shown.length)} {shown.length === 1 ? 'route' : 'routes'}
                    <span
                      aria-hidden
                      className={`text-xl leading-none transition-transform ${open ? 'rotate-45' : ''}`}
                    >
                      +
                    </span>
                  </span>
                </button>
              </h2>
              <div
                className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
              >
                <div className="overflow-hidden" inert={!open}>
                  <ul className="mx-auto max-w-6xl px-5 pb-4 sm:pl-[7.5rem]">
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
                        <li key={route.id} className="border-t border-line first:border-t-0">
                          <button
                            type="button"
                            aria-expanded={routeOpen}
                            onClick={() => {
                              setOpenRoute(routeOpen ? null : route.id);
                            }}
                            className="grid min-h-16 w-full grid-cols-[3.5rem_1fr_auto] items-center gap-x-4 py-3 text-left"
                          >
                            <span className="code text-2xl">{route.code}</span>
                            <span>
                              <span className="block font-semibold">{route.longName}</span>
                              {terminal === null ? null : (
                                <span className="block text-sm text-muted">
                                  Leaves {terminal.name}
                                </span>
                              )}
                            </span>
                            <span className="display text-lg">{format(route.adultFare)}</span>
                          </button>
                          {leg !== null && origin !== null ? (
                            <div className="animate-settle pb-5 pl-0 sm:pl-[4.5rem]">
                              <StopLine stops={leg.stops} zone={zone} />
                              <p className="mt-3">
                                <Link
                                  href={`/bus?${new URLSearchParams({ from: origin, to: destination }).toString()}`}
                                  className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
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
