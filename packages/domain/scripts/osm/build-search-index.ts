/**
 * Turns data/osm/raw/search.json into data/osm/search-index.json, the file the API searches when
 * someone types a place or address. Each entry is [name, kind, category, lat, lng, area].
 * Usage: node scripts/osm/build-search-index.ts [rawDir] [outFile]
 * Data is © OpenStreetMap contributors, ODbL.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildPlaceIndex,
  nearestArea,
  type PlaceEntry,
  type PlaceKind,
} from '../../src/geo/place-search.ts';
import { distanceMeters } from '../../src/geo/geo.ts';

interface Element {
  readonly type: 'node' | 'way' | 'relation';
  readonly id: number;
  readonly lat?: number;
  readonly lon?: number;
  readonly center?: { readonly lat: number; readonly lon: number };
  readonly tags?: Readonly<Record<string, string>>;
}

const raw = resolve(process.argv[2] ?? '../../data/osm/raw');
const outFile = resolve(process.argv[3] ?? '../../data/osm/search-index.json');
const { elements } = JSON.parse(readFileSync(resolve(raw, 'search.json'), 'utf8')) as {
  elements: Element[];
};

const SETTLEMENTS = new Set([
  'city',
  'town',
  'village',
  'hamlet',
  'suburb',
  'neighbourhood',
  'quarter',
  'locality',
  'island',
  'islet',
]);
const KEYS = [
  'amenity',
  'shop',
  'tourism',
  'leisure',
  'aeroway',
  'historic',
  'office',
  'healthcare',
  'craft',
  'natural',
  'building',
];
const PLAIN: Record<string, string> = {
  place_of_worship: 'Place of worship',
  fast_food: 'Fast food',
  bus_station: 'Bus station',
  ferry_terminal: 'Ferry terminal',
  townhall: 'Town hall',
  post_office: 'Post office',
  guest_house: 'Guest house',
  apartment: 'Apartments',
  supermarket: 'Supermarket',
  yes: '',
};
const words = (value: string): string => {
  const plain = PLAIN[value];
  if (plain !== undefined) return plain;
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const point = (e: Element): { lat: number; lng: number } | null => {
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  return lat === undefined || lng === undefined ? null : { lat, lng };
};

interface Draft {
  name: string;
  kind: PlaceKind;
  category: string;
  lat: number;
  lng: number;
}
const drafts: Draft[] = [];
for (const e of elements) {
  const at = point(e);
  const tags = e.tags ?? {};
  if (at === null) continue;
  const name = tags['name']?.trim();
  const settlement = tags['place'];
  if (name !== undefined && name !== '' && settlement !== undefined) {
    if (SETTLEMENTS.has(settlement))
      drafts.push({ name, kind: 'place', category: words(settlement), ...at });
    continue;
  }
  if (name !== undefined && name !== '' && tags['highway'] !== undefined) {
    drafts.push({ name, kind: 'street', category: 'Street', ...at });
    continue;
  }
  if (name !== undefined && name !== '') {
    const key =
      KEYS.find((k) => tags[k] !== undefined && tags[k] !== 'yes') ??
      KEYS.find((k) => tags[k] !== undefined);
    const category = key === undefined ? '' : words(tags[key] ?? '');
    drafts.push({ name, kind: 'poi', category, ...at });
    continue;
  }
  const number = tags['addr:housenumber'];
  const street = tags['addr:street'];
  if (number !== undefined && street !== undefined) {
    drafts.push({ name: `${number} ${street}`, kind: 'address', category: 'Address', ...at });
  }
}

// Settlements first, so every other entry can say which one it is near.
const settlements = buildPlaceIndex(
  drafts.filter((d) => d.kind === 'place').map((d): PlaceEntry => ({ ...d, area: '' })),
);
const entries: PlaceEntry[] = [];
for (const d of drafts) {
  const duplicate = entries.some(
    (x) => x.kind === d.kind && x.name === d.name && distanceMeters(x, d) < 150,
  );
  if (duplicate) continue;
  entries.push({ ...d, area: d.kind === 'place' ? '' : nearestArea(settlements, d) });
}

const round = (n: number): number => Math.round(n * 1e5) / 1e5;
writeFileSync(
  outFile,
  JSON.stringify({
    source: 'OpenStreetMap contributors, ODbL 1.0',
    generatedFrom: JSON.parse(readFileSync(resolve(raw, 'fetched.json'), 'utf8')).fetchedAt,
    entries: entries.map((x) => [x.name, x.kind, x.category, round(x.lat), round(x.lng), x.area]),
  }),
);
const count = (kind: PlaceKind): number => entries.filter((x) => x.kind === kind).length;
console.log(
  `${String(entries.length)} entries: ${String(count('place'))} places, ${String(count('street'))} streets, ${String(count('poi'))} businesses and landmarks, ${String(count('address'))} addresses`,
);
