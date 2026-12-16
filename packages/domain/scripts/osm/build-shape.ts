import { nearestPointOnPolyline, polylineLengthMeters, type LatLng } from '../../src/index.ts';
import { removeSpurs, shortestPath, simplify, snapToRoad, type RoadGraph } from './road-graph.ts';

export interface RoadGraphs {
  /** Follows one-way signs. */
  readonly oneWay: RoadGraph;
  /** Ignores them; used when mapping gaps leave no legal route. */
  readonly twoWay: RoadGraph;
}

export interface ShapeStop {
  readonly name: string;
  readonly position: LatLng;
}

export interface RouteShape {
  readonly points: readonly LatLng[];
  readonly meters: number;
  /** Length of the plain origin-to-destination road, for spotting routes that wander. */
  readonly baselineMeters: number;
  /** Furthest any stop was from the road it was attached to. */
  readonly worstSnapMeters: number;
  readonly warnings: readonly string[];
}

export interface ShapeOptions {
  /** A stop further than this from any road is dropped with a warning. */
  readonly maxSnapMeters: number;
  readonly simplifyMeters: number;
}

export const DEFAULT_SHAPE_OPTIONS: ShapeOptions = { maxSnapMeters: 400, simplifyMeters: 5 };

/**
 * Draws a bus route along real roads: origin, the places it passes, destination.
 *
 * The feed lists "via" places in the order the schedule names them, which is not always the order
 * the bus passes them. So the road from origin to destination is found first, and each via place
 * is put in order by where it falls along that road.
 *
 * @returns the shape, or a plain-words reason it could not be drawn.
 */
export function buildRouteShape(
  graphs: RoadGraphs,
  stops: readonly ShapeStop[],
  options: ShapeOptions = DEFAULT_SHAPE_OPTIONS,
): RouteShape | { readonly error: string } {
  const warnings: string[] = [];
  const used = { ignoredOneWay: false };

  const attached = stops.flatMap((stop) => {
    const snap = snapToRoad(graphs.twoWay, stop.position, options.maxSnapMeters);
    if (snap === null) {
      warnings.push(
        `${stop.name} is more than ${String(options.maxSnapMeters)} m from a road, left out`,
      );
      return [];
    }
    return [{ stop, snap }];
  });
  if (attached.length < 2) return { error: 'fewer than two stops are on a road' };

  const pathBetween = (a: number, b: number): number[] | null => {
    const legal = shortestPath(graphs.oneWay, a, b);
    if (legal !== null) return legal;
    const any = shortestPath(graphs.twoWay, a, b);
    if (any !== null) used.ignoredOneWay = true;
    return any;
  };
  const toLine = (path: readonly number[]): LatLng[] =>
    path.map((id) => graphs.twoWay.nodes.get(id) as LatLng);

  const first = attached[0] as (typeof attached)[number];
  const last = attached[attached.length - 1] as (typeof attached)[number];
  const baseline = pathBetween(first.snap.node, last.snap.node);
  if (baseline === null) return { error: 'the origin and destination are not joined by road' };
  const baselineLine = toLine(baseline);

  const ordered = [
    first,
    ...attached
      .slice(1, -1)
      .map((a) => ({
        a,
        along: nearestPointOnPolyline(a.stop.position, baselineLine)?.alongMeters ?? 0,
      }))
      .sort((x, y) => x.along - y.along)
      .map((x) => x.a),
    last,
  ];

  const nodes: number[] = [];
  for (let i = 0; i + 1 < ordered.length; i += 1) {
    const from = (ordered[i] as (typeof ordered)[number]).snap.node;
    const to = (ordered[i + 1] as (typeof ordered)[number]).snap.node;
    const leg = from === to ? [from] : pathBetween(from, to);
    if (leg === null) {
      warnings.push(
        `no road from ${(ordered[i] as (typeof ordered)[number]).stop.name} to ${(ordered[i + 1] as (typeof ordered)[number]).stop.name}, skipped`,
      );
      continue;
    }
    nodes.push(...(nodes.length > 0 ? leg.slice(1) : leg));
  }

  const line = toLine(removeSpurs(nodes));
  if (line.length < 2) return { error: 'no road path found' };
  if (used.ignoredOneWay) warnings.push('a one-way sign was ignored to join the stops');

  const meters = polylineLengthMeters(line);
  const baselineMeters = polylineLengthMeters(baselineLine);
  if (baselineMeters > 0 && meters / baselineMeters > 1.4) {
    warnings.push(
      `route is ${(meters / baselineMeters).toFixed(1)} times longer than the direct road; check the place order`,
    );
  }
  return {
    points: simplify(line, options.simplifyMeters),
    meters,
    baselineMeters,
    worstSnapMeters: Math.max(...attached.map((a) => a.snap.meters)),
    warnings,
  };
}
