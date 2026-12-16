/**
 * Downloads only the named features used by place search into data/osm/raw/search.json, leaving the
 * places and roads already there alone. Then run build-search-index.ts.
 * Usage: node scripts/osm/fetch-search.ts [outDir]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GRENADA_BBOX } from './osm-types.ts';
import { DEFAULT_ENDPOINTS, runOverpass, searchQuery } from './overpass.ts';

const out = resolve(process.argv[2] ?? '../../data/osm/raw');
const endpoints = process.env['OVERPASS_URL']?.split(',').map((e) => e.trim()) ?? DEFAULT_ENDPOINTS;
mkdirSync(out, { recursive: true });
const search = await runOverpass(searchQuery(GRENADA_BBOX), { endpoints });
writeFileSync(resolve(out, 'search.json'), JSON.stringify(search));
console.log(`named features: ${String(search.elements.length)}`);
