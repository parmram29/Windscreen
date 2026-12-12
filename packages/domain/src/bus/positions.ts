import type { LatLng } from '../geo/geo.ts';
import { normalisePlaceName, samePlace } from './place-names.ts';
import { terminalPlaceName } from './matching.ts';
import type { BusNetwork } from './types.ts';

/**
 * Where a place the buses name is on the map, or null when it has not been located. Terminal towns
 * use the terminal's position until the OpenStreetMap import supplies a better one. Nothing is
 * guessed: a place with no known position has no pin.
 */
export function positionOfPlace(network: BusNetwork, name: string): LatLng | null {
  const imported = network.placePositions.get(normalisePlaceName(name));
  if (imported !== undefined) return imported;
  const terminal = network.terminals.find((t) => samePlace(terminalPlaceName(t), name));
  return terminal?.position ?? null;
}
