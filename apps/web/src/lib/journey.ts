import {
  add,
  busFare,
  findBusMatchesByPlaceNames,
  findBusTransfers,
  normalisePlaceName,
  originTerminal,
  samePlace,
  terminalPlaceName,
  type BusFare,
  type BusNetwork,
  type BusRoute,
  type BusZone,
  type FareDay,
  type Money,
} from '@windscreen/domain';

/** How the rider wants fares worked out. Public holidays are not in the feed, so riders say so. */
export type DayMode = 'today' | 'sunday' | 'holiday';

/** The next Sunday on or after `date` (YYYY-MM-DD). Uses noon UTC so no time zone can shift it. */
export function nextSunday(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}

export function fareDayFor(mode: DayMode, today: string): FareDay {
  if (mode === 'sunday') return { date: nextSunday(today), isPublicHoliday: false };
  return { date: today, isPublicHoliday: mode === 'holiday' };
}

export interface Stop {
  readonly name: string;
  readonly isTerminal: boolean;
  readonly isBoard: boolean;
  readonly isAlight: boolean;
}

/** One ride on one bus, ready to draw. */
export interface Leg {
  readonly route: BusRoute;
  readonly zone: BusZone;
  /** Where the rider gets on, or null when they only said where they are going. */
  readonly board: string | null;
  readonly alight: string;
  readonly fare: BusFare;
  readonly terminalName: string | null;
  /** Stops in the order this ride passes them. */
  readonly stops: readonly Stop[];
}

export interface Transfer {
  readonly hub: string;
  readonly first: Leg;
  readonly second: Leg;
  readonly total: Money;
}

export interface Journey {
  readonly direct: readonly Leg[];
  readonly transfers: readonly Transfer[];
}

function stopsFor(
  network: BusNetwork,
  route: BusRoute,
  board: string | null,
  alight: string,
): Stop[] {
  const ordered = [...route.places].sort((a, b) => a.sequence - b.sequence);
  const named = ordered.map((place) => ({
    name: place.name,
    isTerminal: network.terminals.some((t) => samePlace(terminalPlaceName(t), place.name)),
    isBoard: board !== null && samePlace(place.name, board),
    isAlight: samePlace(place.name, alight),
  }));
  const b = named.findIndex((s) => s.isBoard);
  const a = named.findIndex((s) => s.isAlight);
  // The bus runs both ways, so draw the ride in the direction the rider travels.
  return b !== -1 && a !== -1 && b > a ? named.reverse() : named;
}

export function makeLeg(
  network: BusNetwork,
  route: BusRoute,
  board: string | null,
  alight: string,
  day: FareDay,
): Leg | null {
  const zone = network.zones.get(route.zoneId);
  if (zone === undefined) return null;
  const terminal = originTerminal(route, network.terminals);
  return {
    route,
    zone,
    board,
    alight,
    fare: busFare(network, route, day),
    terminalName: terminal?.name ?? null,
    stops: stopsFor(network, route, board, alight),
  };
}

const byFare = (a: Leg, b: Leg): number =>
  a.fare.total.cents - b.fare.total.cents || a.route.code.localeCompare(b.route.code);

/**
 * Everything a rider can take. With both places: direct buses, or a change at a terminal when
 * none is direct. With only a destination: every bus whose route names it.
 */
export function planJourney(
  network: BusNetwork,
  from: string | null,
  to: string,
  day: FareDay,
): Journey {
  const legs = (leg: Leg | null): Leg[] => (leg === null ? [] : [leg]);

  if (from === null) {
    const direct = network.routes
      .filter((route) => route.places.some((p) => samePlace(p.name, to)))
      .flatMap((route) => legs(makeLeg(network, route, null, to, day)))
      .sort(byFare);
    return { direct, transfers: [] };
  }

  const direct = findBusMatchesByPlaceNames(network, from, to)
    .flatMap((m) =>
      legs(makeLeg(network, m.route, m.board.placeName ?? from, m.alight.placeName ?? to, day)),
    )
    .sort(byFare);
  if (direct.length > 0) return { direct, transfers: [] };

  const transfers = findBusTransfers(network, from, to).flatMap((t): Transfer[] => {
    const hub = terminalPlaceName(t.terminal);
    const first = makeLeg(network, t.first.route, from, hub, day);
    const second = makeLeg(network, t.second.route, hub, to, day);
    return first === null || second === null
      ? []
      : [{ hub, first, second, total: add(first.fare.total, second.fare.total) }];
  });
  return { direct, transfers: transfers.sort((a, b) => a.total.cents - b.total.cents) };
}

export interface PlaceInfo {
  readonly name: string;
  readonly zones: readonly BusZone[];
  readonly isTerminal: boolean;
}

/** Each place riders can pick, with the zones whose buses name it. */
export function placeInfos(network: BusNetwork): PlaceInfo[] {
  const byKey = new Map<string, { name: string; zones: Map<string, BusZone> }>();
  for (const route of network.routes) {
    const zone = network.zones.get(route.zoneId);
    if (zone === undefined) continue;
    for (const place of route.places) {
      const key = normalisePlaceName(place.name);
      const entry = byKey.get(key) ?? { name: place.name, zones: new Map<string, BusZone>() };
      entry.zones.set(zone.id, zone);
      byKey.set(key, entry);
    }
  }
  return [...byKey.values()]
    .map((entry) => ({
      name: entry.name,
      zones: [...entry.zones.values()],
      isTerminal: network.terminals.some((t) => samePlace(terminalPlaceName(t), entry.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** Places matching what was typed: names that start with it first, then names that contain it. */
export function suggestPlaces(places: readonly PlaceInfo[], query: string, limit = 7): PlaceInfo[] {
  const q = normalisePlaceName(query);
  if (q === '') {
    return [...places].sort((a, b) => Number(b.isTerminal) - Number(a.isTerminal)).slice(0, limit);
  }
  const starts: PlaceInfo[] = [];
  const contains: PlaceInfo[] = [];
  for (const place of places) {
    const key = normalisePlaceName(place.name);
    if (key.startsWith(q) || key.split(' ').some((word) => word.startsWith(q))) starts.push(place);
    else if (key.includes(q)) contains.push(place);
  }
  return [...starts, ...contains].slice(0, limit);
}

export function resolvePlace(places: readonly PlaceInfo[], text: string): string | null {
  const t = text.trim();
  return t === '' ? null : (places.find((p) => samePlace(p.name, t))?.name ?? null);
}

/** Number of single-letter edits (add, drop, change) between two strings. */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }
  return prev[b.length] ?? 0;
}

/**
 * Places that look like a mistyped name: "Gouyve" finds Gouyave. Compares the whole name and each
 * word, allowing one slip for short names and two for longer ones.
 */
export function nearbyPlaces(places: readonly PlaceInfo[], typed: string, limit = 3): PlaceInfo[] {
  const q = normalisePlaceName(typed);
  if (q.length < 3) return [];
  const allowed = q.length >= 7 ? 2 : 1;
  return places
    .map((place) => {
      const key = normalisePlaceName(place.name);
      const best = Math.min(editDistance(q, key), ...key.split(' ').map((w) => editDistance(q, w)));
      return { place, best };
    })
    .filter((m) => m.best <= allowed)
    .sort((a, b) => a.best - b.best || a.place.name.localeCompare(b.place.name))
    .slice(0, limit)
    .map((m) => m.place);
}
