import type { LatLng } from '../geo/geo.ts';
import { isInServiceArea } from '../geo/geo.ts';
import { xcd, type Money } from '../money/money.ts';
import { DomainError } from '../shared/errors.ts';
import { parseCsv } from './csv.ts';
import { normalisePlaceName } from './place-names.ts';
import type {
  BusNetwork,
  BusRoute,
  BusZone,
  RoutePlace,
  RoutePlaceRole,
  Terminal,
} from './types.ts';

/** File name to file contents. Missing optional files may be left out. */
export type GtfsFiles = Readonly<Record<string, string>>;

const REQUIRED_FILES = [
  'agency.txt',
  'routes.txt',
  'stops.txt',
  'networks.txt',
  'route_networks.txt',
  'fare_attributes.txt',
  'fare_rules.txt',
  'feed_info.txt',
  'windscreen_route_places.txt',
] as const;

const ROLES: ReadonlySet<string> = new Set<RoutePlaceRole>(['origin', 'via', 'destination']);

/**
 * Builds the bus network from GTFS file contents and checks that every reference resolves.
 * All problems are collected and reported together, so one run shows everything to fix.
 *
 * @throws DomainError with code INVALID_GTFS and `details.problems` listing each issue.
 */
export function loadBusNetwork(files: GtfsFiles): BusNetwork {
  const problems: string[] = [];
  const table = (name: string): Record<string, string>[] => {
    const text = files[name];
    if (text === undefined) return [];
    try {
      return parseCsv(text);
    } catch (error) {
      problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  };

  for (const name of REQUIRED_FILES) {
    if (files[name] === undefined) problems.push(`${name} is missing`);
  }

  const feedInfo = table('feed_info.txt')[0];
  const zones = readZones(table('networks.txt'), problems);
  const terminals = readTerminals(table('stops.txt'), problems);
  const fares = readFares(table('fare_attributes.txt'), problems);
  const zoneOfRoute = indexBy(table('route_networks.txt'), 'route_id', 'network_id');
  const fareOfRoute = indexBy(table('fare_rules.txt'), 'route_id', 'fare_id');
  const placesOfRoute = readPlaces(table('windscreen_route_places.txt'), problems);
  const placePositions = readPlacePositions(
    files['windscreen_place_positions.txt'] === undefined
      ? []
      : table('windscreen_place_positions.txt'),
    problems,
  );
  const shapes = readShapes(files['shapes.txt'] === undefined ? [] : table('shapes.txt'));

  const routes: BusRoute[] = [];
  const colourOfZone = new Map<string, { colourHex: string; textHex: string }>();
  const seen = new Set<string>();
  for (const row of table('routes.txt')) {
    const id = row['route_id'] ?? '';
    if (id === '' || seen.has(id)) {
      problems.push(`routes.txt: route_id "${id}" is empty or repeated`);
      continue;
    }
    seen.add(id);

    const zoneId = zoneOfRoute.get(id);
    const fareId = fareOfRoute.get(id);
    const fare = fareId === undefined ? undefined : fares.get(fareId);
    const places = placesOfRoute.get(id) ?? [];

    if (zoneId === undefined || !zones.has(zoneId)) problems.push(`route ${id} has no zone`);
    if (fare === undefined) problems.push(`route ${id} has no fare`);
    if (!places.some((p) => p.role === 'origin') || !places.some((p) => p.role === 'destination')) {
      problems.push(`route ${id} needs an origin and a destination place`);
    }
    if (zoneId === undefined || fare === undefined) continue;

    colourOfZone.set(zoneId, {
      colourHex: `#${row['route_color'] ?? 'FFFFFF'}`,
      textHex: `#${row['route_text_color'] ?? '000000'}`,
    });

    routes.push({
      id,
      code: row['route_short_name'] ?? id,
      longName: row['route_long_name'] ?? '',
      zoneId,
      adultFare: fare,
      places,
      shape: shapes.get(row['shape_id'] ?? id) ?? null,
    });
  }

  const effective = feedInfo?.['feed_start_date'] ?? '';
  if (!/^\d{8}$/.test(effective)) problems.push('feed_info.txt: feed_start_date must be YYYYMMDD');

  if (problems.length > 0) {
    throw new DomainError('INVALID_GTFS', 'The bus network data is not valid', {
      details: { problems },
    });
  }

  return {
    feedVersion: feedInfo?.['feed_version'] ?? 'unknown',
    faresEffectiveFrom: `${effective.slice(0, 4)}-${effective.slice(4, 6)}-${effective.slice(6, 8)}`,
    zones: new Map([...zones].map(([id, zone]) => [id, { ...zone, ...colourOfZone.get(id) }])),
    terminals,
    routes,
    placePositions,
  };
}

function readZones(
  rows: readonly Record<string, string>[],
  problems: string[],
): Map<string, BusZone> {
  const zones = new Map<string, BusZone>();
  for (const row of rows) {
    const id = row['network_id'] ?? '';
    const label = row['network_name'] ?? '';
    // network_name is written as "Zone 1 (Gold)": the sticker colour sits in brackets.
    const match = /^(.*) \((.*)\)$/.exec(label);
    if (id === '' || match === null) {
      problems.push(`networks.txt: "${label}" should read "Zone name (Sticker colour)"`);
      continue;
    }
    zones.set(id, {
      id,
      name: match[1] ?? label,
      stickerColour: match[2] ?? '',
      colourHex: '',
      textHex: '',
    });
  }
  return zones;
}

function readTerminals(rows: readonly Record<string, string>[], problems: string[]): Terminal[] {
  return rows.flatMap((row) => {
    const position: LatLng = { lat: Number(row['stop_lat']), lng: Number(row['stop_lon']) };
    if (!isInServiceArea(position)) {
      problems.push(`stops.txt: ${row['stop_id'] ?? '?'} is outside Grenada`);
      return [];
    }
    return [
      {
        id: row['stop_id'] ?? '',
        name: row['stop_name'] ?? '',
        position,
        note: row['stop_desc'] ?? '',
      },
    ];
  });
}

function readFares(
  rows: readonly Record<string, string>[],
  problems: string[],
): Map<string, Money> {
  const fares = new Map<string, Money>();
  for (const row of rows) {
    const price = Number(row['price']);
    if (row['currency_type'] !== 'XCD' || !Number.isFinite(price) || price <= 0) {
      problems.push(`fare_attributes.txt: ${row['fare_id'] ?? '?'} needs a positive XCD price`);
      continue;
    }
    fares.set(row['fare_id'] ?? '', xcd(price));
  }
  return fares;
}

function readPlaces(
  rows: readonly Record<string, string>[],
  problems: string[],
): Map<string, RoutePlace[]> {
  const byRoute = new Map<string, RoutePlace[]>();
  for (const row of rows) {
    const role = row['place_role'] ?? '';
    const name = (row['place_name'] ?? '').trim();
    if (!ROLES.has(role) || name === '') {
      problems.push(`windscreen_route_places.txt: bad row for route ${row['route_id'] ?? '?'}`);
      continue;
    }
    const list = byRoute.get(row['route_id'] ?? '') ?? [];
    list.push({ name, sequence: Number(row['place_sequence']), role: role as RoutePlaceRole });
    byRoute.set(row['route_id'] ?? '', list);
  }
  for (const list of byRoute.values()) list.sort((a, b) => a.sequence - b.sequence);
  return byRoute;
}

/** Optional file written by the OpenStreetMap import: place_name, place_lat, place_lon. */
function readPlacePositions(
  rows: readonly Record<string, string>[],
  problems: string[],
): Map<string, LatLng> {
  const positions = new Map<string, LatLng>();
  for (const row of rows) {
    const name = row['place_name'] ?? '';
    const at: LatLng = { lat: Number(row['place_lat']), lng: Number(row['place_lon']) };
    if (name === '' || !isInServiceArea(at)) {
      problems.push(`windscreen_place_positions.txt: bad row for "${name}"`);
      continue;
    }
    positions.set(normalisePlaceName(name), at);
  }
  return positions;
}

function readShapes(rows: readonly Record<string, string>[]): Map<string, LatLng[]> {
  const points = new Map<string, { seq: number; at: LatLng }[]>();
  for (const row of rows) {
    const list = points.get(row['shape_id'] ?? '') ?? [];
    list.push({
      seq: Number(row['shape_pt_sequence']),
      at: { lat: Number(row['shape_pt_lat']), lng: Number(row['shape_pt_lon']) },
    });
    points.set(row['shape_id'] ?? '', list);
  }
  return new Map(
    [...points].map(([id, list]) => [id, list.sort((a, b) => a.seq - b.seq).map((p) => p.at)]),
  );
}

function indexBy(
  rows: readonly Record<string, string>[],
  key: string,
  value: string,
): Map<string, string> {
  return new Map(rows.map((row) => [row[key] ?? '', row[value] ?? '']));
}
