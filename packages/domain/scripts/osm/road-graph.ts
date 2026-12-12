import { distanceMeters, nearestPointOnPolyline, type LatLng } from '../../src/index.ts';
import type { OsmWay } from './osm-types.ts';

/**
 * How much a road costs per metre. A bus follows main roads where it can, so a residential lane
 * counts for more than the same distance on a primary road. Every factor is at least 1, which keeps
 * the straight-line distance a valid lower bound for A*.
 */
const ROAD_COST: Readonly<Record<string, number>> = {
  motorway: 1,
  trunk: 1,
  primary: 1,
  secondary: 1,
  tertiary: 1.05,
  motorway_link: 1.05,
  trunk_link: 1.05,
  primary_link: 1.05,
  secondary_link: 1.05,
  tertiary_link: 1.1,
  unclassified: 1.15,
  residential: 1.25,
  living_street: 1.4,
  road: 1.3,
};

export const ROAD_CLASSES: readonly string[] = Object.keys(ROAD_COST);

interface Edge {
  readonly to: number;
  readonly meters: number;
  readonly cost: number;
}

export interface RoadGraph {
  readonly nodes: ReadonlyMap<number, LatLng>;
  readonly edges: ReadonlyMap<number, readonly Edge[]>;
  /** Grid of node ids for finding the nearest road quickly. */
  readonly grid: ReadonlyMap<string, readonly number[]>;
}

const CELL = 0.005; // about 550 m
const cellOf = (p: LatLng): string =>
  `${String(Math.floor(p.lat / CELL))},${String(Math.floor(p.lng / CELL))}`;

type Direction = 'both' | 'forward' | 'backward';

function directionOf(tags: Readonly<Record<string, string>>): Direction {
  const oneway = tags['oneway'];
  if (oneway === 'yes' || oneway === 'true' || oneway === '1') return 'forward';
  if (oneway === '-1' || oneway === 'reverse') return 'backward';
  if (tags['junction'] === 'roundabout' && oneway !== 'no') return 'forward';
  return 'both';
}

/**
 * Builds a routing graph from OpenStreetMap ways. `honourOneWay` follows one-way signs, which is
 * right for a bus; the caller falls back to two-way when a mapping gap leaves no legal route.
 */
export function buildRoadGraph(ways: readonly OsmWay[], honourOneWay: boolean): RoadGraph {
  const nodes = new Map<number, LatLng>();
  const edges = new Map<number, Edge[]>();
  const add = (from: number, edge: Edge): void => {
    const list = edges.get(from);
    if (list === undefined) edges.set(from, [edge]);
    else list.push(edge);
  };

  for (const way of ways) {
    const tags = way.tags ?? {};
    const factor = ROAD_COST[tags['highway'] ?? ''];
    if (factor === undefined || way.nodes.length !== way.geometry.length) continue;
    const direction = honourOneWay ? directionOf(tags) : 'both';

    for (let i = 0; i < way.nodes.length; i += 1) {
      const id = way.nodes[i] as number;
      const g = way.geometry[i] as { lat: number; lon: number };
      nodes.set(id, { lat: g.lat, lng: g.lon });
    }
    for (let i = 0; i + 1 < way.nodes.length; i += 1) {
      const a = way.nodes[i] as number;
      const b = way.nodes[i + 1] as number;
      if (a === b) continue;
      const meters = distanceMeters(nodes.get(a) as LatLng, nodes.get(b) as LatLng);
      const edge = { meters, cost: meters * factor };
      if (direction !== 'backward') add(a, { to: b, ...edge });
      if (direction !== 'forward') add(b, { to: a, ...edge });
    }
  }

  const grid = new Map<string, number[]>();
  for (const id of edges.keys()) {
    const key = cellOf(nodes.get(id) as LatLng);
    const list = grid.get(key);
    if (list === undefined) grid.set(key, [id]);
    else list.push(id);
  }
  return { nodes, edges, grid };
}

export interface Snap {
  readonly node: number;
  readonly meters: number;
}

/** The nearest road node to a point, or null when no road is within `maxMeters`. */
export function snapToRoad(graph: RoadGraph, p: LatLng, maxMeters = 1500): Snap | null {
  let best: Snap | null = null;
  const reach = Math.ceil(maxMeters / 550) + 1;
  const row = Math.floor(p.lat / CELL);
  const col = Math.floor(p.lng / CELL);
  for (let r = row - reach; r <= row + reach; r += 1) {
    for (let c = col - reach; c <= col + reach; c += 1) {
      for (const id of graph.grid.get(`${String(r)},${String(c)}`) ?? []) {
        const meters = distanceMeters(p, graph.nodes.get(id) as LatLng);
        if (meters <= maxMeters && (best === null || meters < best.meters))
          best = { node: id, meters };
      }
    }
  }
  return best;
}

/** A minimum binary heap keyed by number. */
class Heap {
  private readonly items: { key: number; node: number }[] = [];
  get size(): number {
    return this.items.length;
  }
  push(key: number, node: number): void {
    const a = this.items;
    a.push({ key, node });
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((a[parent] as { key: number }).key <= (a[i] as { key: number }).key) break;
      [a[parent], a[i]] = [a[i] as (typeof a)[number], a[parent] as (typeof a)[number]];
      i = parent;
    }
  }
  pop(): { key: number; node: number } | undefined {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (top === undefined || last === undefined) return undefined;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && (a[l] as { key: number }).key < (a[m] as { key: number }).key) m = l;
        if (r < a.length && (a[r] as { key: number }).key < (a[m] as { key: number }).key) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i] as (typeof a)[number], a[m] as (typeof a)[number]];
        i = m;
      }
    }
    return top;
  }
}

/** The cheapest road path between two nodes (A*), as node ids, or null when they are not joined. */
export function shortestPath(graph: RoadGraph, from: number, to: number): number[] | null {
  if (from === to) return [from];
  const goal = graph.nodes.get(to);
  if (goal === undefined || !graph.nodes.has(from)) return null;
  const cost = new Map<number, number>([[from, 0]]);
  const via = new Map<number, number>();
  const open = new Heap();
  open.push(0, from);
  const done = new Set<number>();

  for (let item = open.pop(); item !== undefined; item = open.pop()) {
    const here = item.node;
    if (here === to) {
      const path = [to];
      for (let at = to; at !== from;) {
        at = via.get(at) as number;
        path.push(at);
      }
      return path.reverse();
    }
    if (done.has(here)) continue;
    done.add(here);
    const base = cost.get(here) as number;
    for (const edge of graph.edges.get(here) ?? []) {
      const next = base + edge.cost;
      if (next < (cost.get(edge.to) ?? Infinity)) {
        cost.set(edge.to, next);
        via.set(edge.to, here);
        open.push(next + distanceMeters(graph.nodes.get(edge.to) as LatLng, goal), edge.to);
      }
    }
  }
  return null;
}

/** Removes out-and-back detours (A, B, A becomes A) that appear when a stop sits on a side street. */
export function removeSpurs(path: readonly number[]): number[] {
  const out: number[] = [];
  for (const node of path) {
    if (out.length >= 2 && out[out.length - 2] === node) out.pop();
    else if (out[out.length - 1] !== node) out.push(node);
  }
  return out;
}

/** Douglas-Peucker simplification: drops points that lie within `toleranceMeters` of the line. */
export function simplify(line: readonly LatLng[], toleranceMeters: number): LatLng[] {
  if (line.length <= 2) return [...line];
  const keep = new Array<boolean>(line.length).fill(false);
  keep[0] = true;
  keep[line.length - 1] = true;
  const stack: [number, number][] = [[0, line.length - 1]];
  for (let range = stack.pop(); range !== undefined; range = stack.pop()) {
    const [start, end] = range;
    let far = -1;
    let farDistance = toleranceMeters;
    const chord = [line[start] as LatLng, line[end] as LatLng];
    for (let i = start + 1; i < end; i += 1) {
      const d = nearestPointOnPolyline(line[i] as LatLng, chord)?.distanceMeters ?? 0;
      if (d > farDistance) {
        far = i;
        farDistance = d;
      }
    }
    if (far !== -1) {
      keep[far] = true;
      stack.push([start, far], [far, end]);
    }
  }
  return line.filter((_, i) => keep[i] === true);
}
