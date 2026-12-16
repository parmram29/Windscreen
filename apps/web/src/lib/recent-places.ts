import type { Spot } from './places-api.ts';

const KEY = 'windscreen.recent-places.v1';
const MAX = 5;

export function readRecentPlaces(): Spot[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is Spot =>
          typeof s === 'object' &&
          s !== null &&
          typeof (s as Spot).label === 'string' &&
          typeof (s as Spot).lat === 'number' &&
          typeof (s as Spot).lng === 'number',
      )
      .slice(0, MAX);
  } catch {
    return [];
  }
}

/** Remembers a destination on this device only, most recent first. */
export function rememberPlace(spot: Spot): void {
  try {
    const rest = readRecentPlaces().filter((s) => s.label !== spot.label);
    localStorage.setItem(
      KEY,
      JSON.stringify([{ ...spot, source: 'search' }, ...rest].slice(0, MAX)),
    );
  } catch {
    // Storage can be full or blocked; recent places are a convenience.
  }
}
