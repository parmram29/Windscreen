import { normalisePlaceName, type LatLng } from '../../src/index.ts';
import type { OsmElement, OsmNode, OsmWay } from './osm-types.ts';

export interface ResolvedPlace {
  readonly position: LatLng;
  /** Where the position came from, such as "node/123" or "way/456". */
  readonly source: string;
}

/** Larger settlements win when two things share a name. */
const PLACE_RANK: Readonly<Record<string, number>> = {
  city: 6,
  town: 5,
  village: 4,
  suburb: 3,
  hamlet: 3,
  neighbourhood: 2,
  quarter: 2,
  locality: 1,
  isolated_dwelling: 0,
};

const keyOf = (tags: Readonly<Record<string, string>> | undefined): string[] =>
  [tags?.['name'], tags?.['alt_name'], tags?.['official_name']]
    .flatMap((v) => (v === undefined ? [] : v.split(';')))
    .map((v) => normalisePlaceName(v))
    .filter((v) => v !== '');

/**
 * Finds each name on the map. A named settlement is preferred; failing that, the middle of a road
 * with that name ("Lagoon Road"). A name that is neither is reported as missing and gets no pin.
 */
export function resolvePlaces(
  names: readonly string[],
  elements: readonly OsmElement[],
): { found: Map<string, ResolvedPlace>; missing: string[] } {
  const settlements = new Map<string, { rank: number; node: OsmNode }>();
  const roads = new Map<string, OsmWay>();

  for (const el of elements) {
    if (el.type === 'node') {
      const rank = PLACE_RANK[el.tags?.['place'] ?? ''];
      if (rank === undefined) continue;
      for (const key of keyOf(el.tags)) {
        const current = settlements.get(key);
        if (current === undefined || rank > current.rank) settlements.set(key, { rank, node: el });
      }
    } else if (el.tags?.['highway'] !== undefined) {
      for (const key of keyOf(el.tags)) {
        const current = roads.get(key);
        // The longest way of that name is the best guess for "the road".
        if (current === undefined || el.nodes.length > current.nodes.length) roads.set(key, el);
      }
    }
  }

  const found = new Map<string, ResolvedPlace>();
  const missing: string[] = [];
  for (const name of names) {
    const key = normalisePlaceName(name);
    const settlement = settlements.get(key);
    const road = roads.get(key);
    if (settlement !== undefined) {
      found.set(name, {
        position: { lat: settlement.node.lat, lng: settlement.node.lon },
        source: `node/${String(settlement.node.id)}`,
      });
    } else if (road !== undefined) {
      const mid = road.geometry[Math.floor(road.geometry.length / 2)];
      if (mid === undefined) missing.push(name);
      else
        found.set(name, {
          position: { lat: mid.lat, lng: mid.lon },
          source: `way/${String(road.id)}`,
        });
    } else {
      missing.push(name);
    }
  }
  return { found, missing };
}
