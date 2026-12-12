import { ROAD_CLASSES } from './road-graph.ts';
import type { BBox, OverpassResult } from './osm-types.ts';

const box = (b: BBox): string =>
  `${String(b.south)},${String(b.west)},${String(b.north)},${String(b.east)}`;

/** Settlements, neighbourhoods and localities: the names riders type. */
export function placesQuery(bbox: BBox): string {
  return `[out:json][timeout:120];node["place"~"^(city|town|village|hamlet|suburb|neighbourhood|quarter|locality)$"]["name"](${box(bbox)});out;`;
}

/** Roads a bus can use, with each node's position so shapes can be drawn without a second call. */
export function roadsQuery(bbox: BBox): string {
  return `[out:json][timeout:300][maxsize:536870912];way["highway"~"^(${ROAD_CLASSES.join('|')})$"](${box(bbox)});out geom;`;
}

export const DEFAULT_ENDPOINT = 'https://overpass-api.de/api/interpreter';
const USER_AGENT = 'Windscreen-data-import/0.1 (https://github.com/parmram29/Windscreen)';

/**
 * Runs one Overpass query. Retries on busy-server answers (429, 502, 503, 504) with a growing
 * wait, as the Overpass operators ask. Run it rarely: the result is cached by the caller.
 */
export async function runOverpass(
  query: string,
  endpoint: string = DEFAULT_ENDPOINT,
  attempts = 4,
): Promise<OverpassResult> {
  let lastProblem = '';
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT },
        body: new URLSearchParams({ data: query }),
      });
      if (response.ok) return (await response.json()) as OverpassResult;
      lastProblem = `HTTP ${String(response.status)}`;
      if (![429, 502, 503, 504].includes(response.status)) break;
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : String(error);
    }
    if (attempt < attempts) await new Promise((r) => setTimeout(r, 15_000 * attempt));
  }
  throw new Error(`Overpass query failed (${lastProblem}) at ${endpoint}`);
}
