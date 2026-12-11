import { nearestPointOnPolyline, type LatLng } from '../geo/geo.ts';
import { samePlace } from './place-names.ts';
import type { BusNetwork, BusRoute, BusZone, Terminal } from './types.ts';

/** One end of a trip: where the rider is, plus the place names a geocoder gave for that spot. */
export interface TripEnd {
  readonly position: LatLng;
  /** Locality, neighbourhood and similar names, most specific first. May be empty. */
  readonly placeNames: readonly string[];
}

export interface MatchingPolicy {
  /** Furthest a rider is asked to walk to or from the road a bus runs on. */
  readonly maxWalkMeters: number;
  /**
   * Zone buses often go a short way off their printed route within the zone. A road this much
   * further than `maxWalkMeters` still matches, at lower confidence, with a note to ask the driver.
   */
  readonly offRouteAllowanceMeters: number;
  /** Shortest ride worth suggesting; anything shorter is a walk. */
  readonly minRideMeters: number;
}

/** Defaults chosen for review; see docs/adr/0004-bus-matching.md. */
export const DEFAULT_MATCHING_POLICY: MatchingPolicy = Object.freeze({
  maxWalkMeters: 600,
  offRouteAllowanceMeters: 900,
  minRideMeters: 400,
});

/**
 * How sure the match is.
 * - `on-route`: the rider is within walking distance of the road the route follows.
 * - `off-route`: within the zone's usual off-route allowance; the rider should ask the driver.
 * - `by-place-name`: the route has no road shape yet and matched on the places it names.
 */
export type MatchConfidence = 'on-route' | 'off-route' | 'by-place-name';

export interface BoardingPoint {
  /** Where on the road to stand, when the route's shape is known. */
  readonly point: LatLng | null;
  readonly walkMeters: number | null;
  /** The place on the route that matched, when matched by name. */
  readonly placeName: string | null;
}

export interface BusMatch {
  readonly route: BusRoute;
  readonly zone: BusZone;
  readonly board: BoardingPoint;
  readonly alight: BoardingPoint;
  readonly confidence: MatchConfidence;
}

const CONFIDENCE_RANK: Readonly<Record<MatchConfidence, number>> = {
  'on-route': 0,
  'off-route': 1,
  'by-place-name': 2,
};

/**
 * Finds every route that can carry the rider from `origin` to `destination` in one ride.
 * Buses run both ways along a route, so direction is not checked.
 */
export function findBusMatches(
  network: BusNetwork,
  origin: TripEnd,
  destination: TripEnd,
  policy: MatchingPolicy = DEFAULT_MATCHING_POLICY,
): BusMatch[] {
  const matches: BusMatch[] = [];
  for (const route of network.routes) {
    const zone = network.zones.get(route.zoneId);
    if (zone === undefined) continue;
    const match =
      route.shape === null
        ? matchByPlaceName(route, origin, destination)
        : matchByShape(route.shape, origin, destination, policy);
    if (match !== null) matches.push({ route, zone, ...match });
  }
  return matches.sort(
    (a, b) =>
      CONFIDENCE_RANK[a.confidence] - CONFIDENCE_RANK[b.confidence] ||
      walkOf(a) - walkOf(b) ||
      a.route.adultFare.cents - b.route.adultFare.cents,
  );
}

type PartialMatch = Pick<BusMatch, 'board' | 'alight' | 'confidence'>;

function matchByShape(
  shape: readonly LatLng[],
  origin: TripEnd,
  destination: TripEnd,
  policy: MatchingPolicy,
): PartialMatch | null {
  const board = nearestPointOnPolyline(origin.position, shape);
  const alight = nearestPointOnPolyline(destination.position, shape);
  if (board === null || alight === null) return null;

  const reach = policy.maxWalkMeters + policy.offRouteAllowanceMeters;
  if (board.distanceMeters > reach || alight.distanceMeters > reach) return null;
  if (Math.abs(alight.alongMeters - board.alongMeters) < policy.minRideMeters) return null;

  const withinWalk =
    board.distanceMeters <= policy.maxWalkMeters && alight.distanceMeters <= policy.maxWalkMeters;
  return {
    board: { point: board.point, walkMeters: Math.round(board.distanceMeters), placeName: null },
    alight: { point: alight.point, walkMeters: Math.round(alight.distanceMeters), placeName: null },
    confidence: withinWalk ? 'on-route' : 'off-route',
  };
}

function matchByPlaceName(
  route: BusRoute,
  origin: TripEnd,
  destination: TripEnd,
): PartialMatch | null {
  const servedPlace = (end: TripEnd): string | null => {
    for (const name of end.placeNames) {
      const hit = route.places.find((p) => samePlace(p.name, name));
      if (hit !== undefined) return hit.name;
    }
    return null;
  };

  const from = servedPlace(origin);
  const to = servedPlace(destination);
  if (from === null || to === null || samePlace(from, to)) return null;
  return {
    board: { point: null, walkMeters: null, placeName: from },
    alight: { point: null, walkMeters: null, placeName: to },
    confidence: 'by-place-name',
  };
}

function walkOf(match: BusMatch): number {
  return (match.board.walkMeters ?? 0) + (match.alight.walkMeters ?? 0);
}

/** The terminal where a route's named origin town is, if it starts at one. */
export function originTerminal(route: BusRoute, terminals: readonly Terminal[]): Terminal | null {
  const origin = route.places.find((p) => p.role === 'origin');
  if (origin === undefined) return null;
  return terminals.find((t) => t.name.startsWith(origin.name)) ?? null;
}
