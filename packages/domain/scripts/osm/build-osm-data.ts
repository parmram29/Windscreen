/**
 * Turns the OpenStreetMap download into the feed's map data:
 *   data/gtfs/windscreen_place_positions.txt  where each place the buses name is
 *   data/gtfs/shapes.txt                      the road each bus route follows
 *   apps/web/public/map/route-shapes.json     the same shapes, small, for the app's map
 *   data/osm/IMPORT.md                        what was found, what was not, and what to check
 *
 * Nothing is invented: a place not found in OpenStreetMap gets no position, and a route that
 * cannot be joined by road gets no shape. Both are listed in IMPORT.md.
 *
 * Usage: node scripts/osm/build-osm-data.ts [rawDir] [gtfsDir] [webPublicDir]
 * Data is © OpenStreetMap contributors, ODbL. See data/gtfs/SOURCES.md.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { distanceMeters, loadBusNetwork, terminalPlaceName, type LatLng } from '../../src/index.ts';
import { buildRouteShape, type RouteShape } from './build-shape.ts';
import type { OsmWay, OverpassResult } from './osm-types.ts';
import { resolvePlaces } from './resolve-places.ts';
import { buildRoadGraph } from './road-graph.ts';

const rawDir = resolve(process.argv[2] ?? '../../data/osm/raw');
const gtfsDir = resolve(process.argv[3] ?? '../../data/gtfs');
const publicDir = resolve(process.argv[4] ?? '../../apps/web/public/map');
const reportPath = resolve(gtfsDir, '../osm/IMPORT.md');

const read = (name: string): OverpassResult =>
  JSON.parse(readFileSync(resolve(rawDir, name), 'utf8')) as OverpassResult;
const places = read('places.json');
const roads = read('roads.json');
const fetched = JSON.parse(readFileSync(resolve(rawDir, 'fetched.json'), 'utf8')) as {
  fetchedAt: string;
};

const files = Object.fromEntries(
  readdirSync(gtfsDir)
    .filter(
      (n) => n.endsWith('.txt') && n !== 'shapes.txt' && n !== 'windscreen_place_positions.txt',
    )
    .map((n) => [n, readFileSync(resolve(gtfsDir, n), 'utf8')]),
);
const network = loadBusNetwork(files);

const ways = roads.elements.filter((e): e is OsmWay => e.type === 'way');
const graphs = { oneWay: buildRoadGraph(ways, true), twoWay: buildRoadGraph(ways, false) };
if (graphs.twoWay.edges.size === 0) throw new Error('No usable roads in roads.json');

// 1. Where each place is.
const names = [
  ...new Set([
    ...network.routes.flatMap((r) => r.places.map((p) => p.name)),
    ...network.terminals.map(terminalPlaceName),
  ]),
].sort((a, b) => a.localeCompare(b, 'en'));
const { found, missing } = resolvePlaces(names, [...places.elements, ...ways]);

const q = (v: string): string => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const fix = (n: number): string => n.toFixed(5);

writeFileSync(
  resolve(gtfsDir, 'windscreen_place_positions.txt'),
  [
    'place_name,place_lat,place_lon,osm_ref',
    ...[...found].map(
      ([name, r]) => `${q(name)},${fix(r.position.lat)},${fix(r.position.lng)},${r.source}`,
    ),
    '',
  ].join('\n'),
);

// 2. The road each route follows.
const shapes = new Map<string, RouteShape>();
const failed: { code: string; why: string }[] = [];
const missingVias: { code: string; names: string[] }[] = [];
for (const route of network.routes) {
  // A line must run from where the bus starts to where it ends. If either end is not on the map,
  // drawing to some other place would show a route that is not the bus's route.
  const ends = ['origin', 'destination'].map((role) => route.places.find((p) => p.role === role));
  const absent = ends.flatMap((end) =>
    end === undefined || found.has(end.name) ? [] : [end.name],
  );
  if (absent.length > 0) {
    failed.push({ code: route.code, why: `${absent.join(' and ')} not found on the map` });
    continue;
  }
  const stops = route.places.flatMap((p) => {
    const hit = found.get(p.name);
    return hit === undefined ? [] : [{ name: p.name, position: hit.position }];
  });
  const result = buildRouteShape(graphs, stops);
  if ('error' in result) failed.push({ code: route.code, why: result.error });
  else {
    shapes.set(route.id, result);
    const lost = route.places.filter((p) => !found.has(p.name)).map((p) => p.name);
    if (lost.length > 0) missingVias.push({ code: route.code, names: lost });
  }
}

const rows = ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence,shape_dist_traveled'];
const forWeb: Record<string, [number, number][]> = {};
for (const [id, shape] of shapes) {
  let along = 0;
  shape.points.forEach((p: LatLng, i: number) => {
    const prev = shape.points[i - 1];
    if (prev !== undefined) along += distanceMeters(prev, p);
    rows.push(`${id},${fix(p.lat)},${fix(p.lng)},${String(i)},${along.toFixed(0)}`);
  });
  forWeb[id] = shape.points.map((p) => [Number(fix(p.lat)), Number(fix(p.lng))]);
}
writeFileSync(resolve(gtfsDir, 'shapes.txt'), `${rows.join('\n')}\n`);
mkdirSync(publicDir, { recursive: true });
writeFileSync(resolve(publicDir, 'route-shapes.json'), JSON.stringify(forWeb));

// 3. A report to read before trusting any of it.
const flagged = [...shapes].filter(([, s]) => s.warnings.length > 0 || s.worstSnapMeters > 150);
mkdirSync(resolve(reportPath, '..'), { recursive: true });
writeFileSync(
  reportPath,
  [
    '# OpenStreetMap import report',
    '',
    `Generated by \`packages/domain/scripts/osm/build-osm-data.ts\` from an Overpass download taken ${fetched.fetchedAt}.`,
    'Data © OpenStreetMap contributors, ODbL 1.0.',
    '',
    `- Places the buses name: ${String(names.length)}. Located: ${String(found.size)}. Not found: ${String(missing.length)}.`,
    `- Routes: ${String(network.routes.length)}. Drawn along roads: ${String(shapes.size)}. Not drawn: ${String(failed.length)}.`,
    `- Roads read: ${String(ways.length)} ways.`,
    '',
    '## Places with no position (no pin is shown for these)',
    '',
    ...(missing.length === 0 ? ['None.'] : missing.map((n) => `- ${n}`)),
    '',
    '## Routes not drawn',
    '',
    ...(failed.length === 0 ? ['None.'] : failed.map((f) => `- ${f.code}: ${f.why}`)),
    '',
    '## Routes drawn without some places they pass (the line may cut a corner)',
    '',
    ...(missingVias.length === 0
      ? ['None.']
      : missingVias.map((m) => `- ${m.code}: ${m.names.join(', ')}`)),
    '',
    '## Routes to check by eye before relying on their line',
    '',
    ...(flagged.length === 0
      ? ['None.']
      : flagged.map(([id, s]) => {
          const code = network.routes.find((r) => r.id === id)?.code ?? id;
          return `- ${code}: ${[...s.warnings, ...(s.worstSnapMeters > 150 ? [`a stop was ${s.worstSnapMeters.toFixed(0)} m from the road`] : [])].join('; ')}`;
        })),
    '',
  ].join('\n'),
);

console.log(
  `positions: ${String(found.size)}/${String(names.length)}; shapes: ${String(shapes.size)}/${String(network.routes.length)}; flagged: ${String(flagged.length)}`,
);
