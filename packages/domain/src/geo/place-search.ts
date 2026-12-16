import { distanceMeters, type LatLng } from './geo.ts';

/**
 * Search over the named things on the map: streets, settlements, businesses, landmarks and the
 * addresses OpenStreetMap holds. Pure and in memory, so the API can answer from a file with no
 * outside service. What it can find is exactly what the map data names; anything else is reached
 * by placing a pin (see docs/adr/0012-place-search.md).
 */
export const PLACE_KINDS = ['street', 'place', 'poi', 'address'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export interface PlaceEntry {
  readonly name: string;
  readonly kind: PlaceKind;
  readonly lat: number;
  readonly lng: number;
  /** What sort of thing it is, as a rider would say it: "Restaurant", "Beach", "Hospital". */
  readonly category: string;
  /** The nearest settlement, to tell two streets of the same name apart. */
  readonly area: string;
}

export interface PlaceHit extends PlaceEntry {
  readonly distanceMeters: number | null;
}

export interface PlaceIndex {
  readonly entries: readonly PlaceEntry[];
  /** Normalised name for each entry, same order. */
  readonly keys: readonly string[];
}

/** Lower case, accents and punctuation removed, so "Lance aux Épines" matches "lance aux epines". */
export function normaliseName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/\bst\.?\s/g, 'saint ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildPlaceIndex(entries: readonly PlaceEntry[]): PlaceIndex {
  return { entries, keys: entries.map((e) => normaliseName(e.name)) };
}

const KIND_WEIGHT: Record<PlaceKind, number> = { place: 30, poi: 20, street: 10, address: 0 };

/**
 * Ranks entries for what someone has typed so far. Every word typed must start a word in the name
 * (so "grand an" finds "Grand Anse"); a full match beats a prefix beats a later word. Near the
 * given point breaks ties and lifts local results, but never hides a far one.
 */
export function searchPlaces(
  index: PlaceIndex,
  query: string,
  options: { near?: LatLng; limit?: number } = {},
): PlaceHit[] {
  const words = normaliseName(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const limit = options.limit ?? 8;
  const scored: { entry: PlaceEntry; score: number; distance: number | null }[] = [];

  for (let i = 0; i < index.entries.length; i += 1) {
    const key = index.keys[i] ?? '';
    const entry = index.entries[i];
    if (entry === undefined) continue;
    const nameWords = key.split(' ');
    let score = 0;
    let ok = true;
    for (const word of words) {
      const at = nameWords.findIndex((n) => n.startsWith(word));
      if (at === -1) {
        ok = false;
        break;
      }
      score += at === 0 ? 20 : 8;
      if (nameWords[at] === word) score += 6;
    }
    if (!ok) continue;
    if (key === words.join(' ')) score += 60;
    else if (key.startsWith(words.join(' '))) score += 25;
    score += KIND_WEIGHT[entry.kind];
    // Shorter names are likelier to be what was meant than long ones that merely contain it.
    score -= Math.min(key.length, 40) * 0.3;
    const distance = options.near === undefined ? null : distanceMeters(options.near, entry);
    if (distance !== null) score += Math.max(0, 15 - distance / 2000);
    scored.push({ entry, score, distance });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  const seen = new Set<string>();
  const hits: PlaceHit[] = [];
  for (const { entry, distance } of scored) {
    // Streets are cut into many pieces; show each name once per settlement.
    const id = `${normaliseName(entry.name)}|${normaliseName(entry.area)}|${entry.kind}`;
    if (seen.has(id)) continue;
    seen.add(id);
    hits.push({ ...entry, distanceMeters: distance === null ? null : Math.round(distance) });
    if (hits.length >= limit) break;
  }
  return hits;
}

/**
 * The best name for a point on the map: a place or street within `maxMeters`, preferring the
 * closest. Returns null in open country, so the caller can say "Dropped pin" instead of guessing.
 */
export function nearestPlace(index: PlaceIndex, point: LatLng, maxMeters = 150): PlaceHit | null {
  let best: PlaceHit | null = null;
  for (const entry of index.entries) {
    if (entry.kind === 'place') continue; // A settlement's pin is its centre, not an address.
    const d = distanceMeters(point, entry);
    if (d > maxMeters) continue;
    if (best === null || d < (best.distanceMeters ?? Infinity)) {
      best = { ...entry, distanceMeters: Math.round(d) };
    }
  }
  return best;
}

/** The nearest settlement name, for labelling a point. Empty when none is within `maxMeters`. */
export function nearestArea(index: PlaceIndex, point: LatLng, maxMeters = 8000): string {
  let best = '';
  let bestDistance = maxMeters;
  for (const entry of index.entries) {
    if (entry.kind !== 'place') continue;
    const d = distanceMeters(point, entry);
    if (d < bestDistance) {
      best = entry.name;
      bestDistance = d;
    }
  }
  return best;
}
