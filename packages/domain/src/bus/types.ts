import type { LatLng } from '../geo/geo.ts';
import type { Money } from '../money/money.ts';

/** A colour-coded zone. Every bus shows its zone's colour on a windscreen sticker. */
export interface BusZone {
  readonly id: string;
  readonly name: string;
  readonly stickerColour: string;
  readonly colourHex: string;
  readonly textHex: string;
}

export interface Terminal {
  readonly id: string;
  readonly name: string;
  readonly position: LatLng;
  readonly note: string;
}

export type RoutePlaceRole = 'origin' | 'via' | 'destination';

export interface RoutePlace {
  readonly name: string;
  readonly sequence: number;
  readonly role: RoutePlaceRole;
}

export interface BusRoute {
  readonly id: string;
  /** The code riders see, such as "1C" or "9SP". */
  readonly code: string;
  readonly longName: string;
  readonly zoneId: string;
  readonly adultFare: Money;
  readonly places: readonly RoutePlace[];
  /** The road the bus follows, or null until the shape has been imported. */
  readonly shape: readonly LatLng[] | null;
}

export interface BusNetwork {
  readonly feedVersion: string;
  /** First day the fares in this feed apply, as YYYY-MM-DD in Grenada time. */
  readonly faresEffectiveFrom: string;
  readonly zones: ReadonlyMap<string, BusZone>;
  readonly terminals: readonly Terminal[];
  readonly routes: readonly BusRoute[];
  /**
   * Where places are on the map, from OpenStreetMap, keyed by normalised place name. Empty until
   * the import has run; a place missing here simply has no pin.
   */
  readonly placePositions: ReadonlyMap<string, LatLng>;
}
