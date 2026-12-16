/**
 * Downloads the places and roads of Grenada, Carriacou and Petite Martinique from OpenStreetMap
 * (through the Overpass API) into data/osm/raw. Run rarely: roads change slowly and the Overpass
 * service is shared. Then run build-osm-data.ts to turn them into route shapes.
 *
 * Usage: node scripts/osm/fetch-osm.ts [outDir]   (set OVERPASS_URL to one or more comma-separated servers)
 * Data is © OpenStreetMap contributors, ODbL. See data/gtfs/SOURCES.md.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GRENADA_BBOX } from './osm-types.ts';
import {
  DEFAULT_ENDPOINTS,
  placesQuery,
  roadsQuery,
  runOverpass,
  searchQuery,
} from './overpass.ts';

const out = resolve(process.argv[2] ?? '../../data/osm/raw');
const endpoints = process.env['OVERPASS_URL']?.split(',').map((e) => e.trim()) ?? DEFAULT_ENDPOINTS;
mkdirSync(out, { recursive: true });

const places = await runOverpass(placesQuery(GRENADA_BBOX), { endpoints });
writeFileSync(resolve(out, 'places.json'), JSON.stringify(places));
console.log(`places: ${String(places.elements.length)}`);

const roads = await runOverpass(roadsQuery(GRENADA_BBOX), { endpoints });
writeFileSync(resolve(out, 'roads.json'), JSON.stringify(roads));
console.log(`roads: ${String(roads.elements.length)} ways`);
const search = await runOverpass(searchQuery(GRENADA_BBOX), { endpoints });
writeFileSync(resolve(out, 'search.json'), JSON.stringify(search));
console.log(`named features: ${String(search.elements.length)}`);
writeFileSync(
  resolve(out, 'fetched.json'),
  JSON.stringify({ fetchedAt: new Date().toISOString(), endpoints }),
);
