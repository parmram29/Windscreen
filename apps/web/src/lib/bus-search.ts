import {
  busFare,
  format,
  normalisePlaceName,
  samePlace,
  type BusNetwork,
  type BusRoute,
  type BusZone,
  type FareDay,
} from '@windscreen/domain';

/** One bus a rider could take, ready to show. */
export interface BusResult {
  readonly route: BusRoute;
  readonly zone: BusZone;
  readonly terminalName: string | null;
  readonly fare: string;
  readonly fareCents: number;
  readonly hasSurcharge: boolean;
  readonly isEstimate: boolean;
}

export interface BusSearch {
  readonly results: readonly BusResult[];
  /** Place names close to what was typed, offered when nothing matched exactly. */
  readonly suggestions: readonly string[];
}

/**
 * Buses whose route names both places, matched by name because the feed has no road shapes yet.
 * Buses run both ways and the feed lists via places in schedule order, so order is not checked.
 */
export function searchBuses(
  network: BusNetwork,
  query: { readonly to: string; readonly from?: string | undefined },
  day: FareDay,
): BusSearch {
  const names = (route: BusRoute): string[] => route.places.map((p) => p.name);
  const serves = (route: BusRoute, place: string): boolean =>
    names(route).some((name) => samePlace(name, place));

  const from = query.from?.trim();
  const matching = network.routes.filter(
    (route) =>
      serves(route, query.to) && (from === undefined || from === '' || serves(route, from)),
  );

  const results = matching
    .map((route): BusResult | null => {
      const zone = network.zones.get(route.zoneId);
      if (zone === undefined) return null;
      const fare = busFare(network, route, day);
      const origin = route.places.find((p) => p.role === 'origin')?.name;
      const terminal =
        origin === undefined
          ? undefined
          : network.terminals.find((t) => samePlace(t.name.replace(/ Bus Terminal$/, ''), origin));
      return {
        route,
        zone,
        terminalName: terminal?.name ?? null,
        fare: format(fare.total),
        fareCents: fare.total.cents,
        hasSurcharge: fare.surcharge.cents > 0,
        isEstimate: fare.isEstimate,
      };
    })
    .filter((result): result is BusResult => result !== null)
    .sort((a, b) => a.fareCents - b.fareCents || a.route.code.localeCompare(b.route.code));

  return {
    results,
    suggestions: results.length === 0 ? closePlaces(network, query.to) : [],
  };
}

/** Every place the routes name, once each, in alphabetical order. */
export function placeNames(network: BusNetwork): string[] {
  const byKey = new Map<string, string>();
  for (const route of network.routes) {
    for (const place of route.places) {
      const key = normalisePlaceName(place.name);
      if (!byKey.has(key)) byKey.set(key, place.name);
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

function closePlaces(network: BusNetwork, typed: string): string[] {
  const key = normalisePlaceName(typed);
  if (key.length < 2) return [];
  return placeNames(network)
    .filter((name) => {
      const candidate = normalisePlaceName(name);
      return candidate.startsWith(key) || candidate.split(' ').some((word) => word.startsWith(key));
    })
    .slice(0, 5);
}

/** Zones in the order riders know them: mainland 1 to 9, then Carriacou. */
export function zonesInOrder(network: BusNetwork): BusZone[] {
  const rank = (id: string): number => {
    const n = Number(id.replace(/^zone-C?/, ''));
    return Number.isNaN(n) ? 99 : n;
  };
  return [...network.zones.values()].sort((a, b) => rank(a.id) - rank(b.id));
}

/** "Zone 1 (Gold)" becomes "Zone 1"; the colour is shown by the sticker itself. */
export function zoneLabel(zone: BusZone): string {
  return zone.name.replace(/\s*\(.*\)$/, '');
}
