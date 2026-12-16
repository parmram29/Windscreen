import { ROAD_CLASSES } from './road-graph.ts';
import type { BBox, OverpassResult } from './osm-types.ts';

const box = (b: BBox): string =>
  `${String(b.south)},${String(b.west)},${String(b.north)},${String(b.east)}`;

/** Settlements, neighbourhoods and localities: the names riders type. */
export function placesQuery(bbox: BBox): string {
  return `[out:json][timeout:120];node["place"~"^(city|town|village|hamlet|suburb|neighbourhood|quarter|locality)$"]["name"](${box(bbox)});out;`;
}

/**
 * Everything with a name that someone might travel to: streets, settlements, shops, restaurants,
 * hotels, beaches, schools, clinics, churches, and addresses with a street and number. `out center`
 * gives a single point for areas and ways.
 */
export function searchQuery(bbox: BBox): string {
  const b = box(bbox);
  const named = [
    'amenity',
    'shop',
    'tourism',
    'leisure',
    'aeroway',
    'historic',
    'office',
    'healthcare',
    'craft',
  ]
    .map((key) => `nwr["name"]["${key}"](${b});`)
    .join('');
  return `[out:json][timeout:240][maxsize:536870912];(${named}nwr["name"]["natural"~"^(beach|bay|peak|cape|spring|waterfall|cave_entrance)$"](${b});nwr["name"]["building"~"^(church|cathedral|chapel|school|hospital|hotel|civic|public|university)$"](${b});nwr["name"]["place"](${b});way["name"]["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian)$"](${b});nwr["addr:housenumber"]["addr:street"](${b}););out center tags;`;
}

/** Roads a bus can use, with each node's position so shapes can be drawn without a second call. */
export function roadsQuery(bbox: BBox): string {
  return `[out:json][timeout:300][maxsize:536870912];way["highway"~"^(${ROAD_CLASSES.join('|')})$"](${box(bbox)});out geom;`;
}

/**
 * Public Overpass servers, tried in this order. Any one of them can be down or refuse a cloud
 * address, so the import moves on to the next. Set OVERPASS_URL (comma separated) to use others.
 */
export const DEFAULT_ENDPOINTS: readonly string[] = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const USER_AGENT = 'Windscreen-data-import/0.1 (https://github.com/parmram29/Windscreen)';

export interface OverpassOptions {
  readonly endpoints?: readonly string[];
  /** Tries per server before moving to the next one. */
  readonly attemptsPerEndpoint?: number;
  /** Wait before a retry on the same server, multiplied by the attempt number. */
  readonly retryDelayMs?: number;
}

/** Reads a server's answer as OverpassResult, or says in a few words why it is not one. */
async function readAnswer(response: Response): Promise<OverpassResult | string> {
  if (!response.ok) return `HTTP ${String(response.status)}`;
  const text = await response.text();
  // Some servers answer 200 with an HTML page when their database is down or the query ran out.
  const runtime = /runtime error: ([^<]*)/.exec(text)?.[1]?.trim();
  if (runtime !== undefined) return `server error: ${runtime}`;
  try {
    const parsed = JSON.parse(text) as Partial<OverpassResult>;
    if (Array.isArray(parsed.elements)) return parsed as OverpassResult;
    return 'answer had no elements';
  } catch {
    return 'answer was not JSON';
  }
}

/**
 * Runs one Overpass query. Retries a busy server (429, 502, 503, 504) with a growing wait, as the
 * operators ask, then moves to the next server. Run it rarely: callers cache the result.
 */
export async function runOverpass(
  query: string,
  options: OverpassOptions = {},
): Promise<OverpassResult> {
  const endpoints = options.endpoints ?? DEFAULT_ENDPOINTS;
  const attempts = options.attemptsPerEndpoint ?? 2;
  const delay = options.retryDelayMs ?? 15_000;
  const problems: string[] = [];

  for (const endpoint of endpoints) {
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      let problem: string;
      let retryable = true;
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            'user-agent': USER_AGENT,
          },
          body: new URLSearchParams({ data: query }),
        });
        const answer = await readAnswer(response);
        if (typeof answer !== 'string') return answer;
        problem = answer;
        retryable = [429, 502, 503, 504].includes(response.status);
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
      }
      if (attempt === attempts || !retryable) {
        problems.push(`${endpoint}: ${problem}`);
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, delay * attempt));
    }
  }
  throw new Error(`Every Overpass server failed:\n  ${problems.join('\n  ')}`);
}
