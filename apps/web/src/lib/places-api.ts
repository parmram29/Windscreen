import { api } from './api-client.ts';

export interface Place {
  readonly name: string;
  readonly kind: 'street' | 'place' | 'poi' | 'address';
  readonly category: string;
  /** The settlement it is in or near; tells two streets of one name apart. */
  readonly area: string;
  readonly lat: number;
  readonly lng: number;
  readonly distanceMeters: number | null;
}

/** A point someone chose, with the words to show for it. */
export interface Spot {
  readonly label: string;
  readonly lat: number;
  readonly lng: number;
  /** How it was chosen, so the screen can say "Current location" rather than a street. */
  readonly source: 'search' | 'gps' | 'map' | 'google';
}

export const searchPlaces = (
  query: string,
  near: { lat: number; lng: number } | null,
  signal?: AbortSignal,
): Promise<Place[]> => {
  const params = new URLSearchParams({ q: query, limit: '8' });
  if (near !== null) {
    params.set('lat', String(near.lat));
    params.set('lng', String(near.lng));
  }
  return api<{ items: Place[] }>('GET', `/places/search?${params.toString()}`, undefined, {
    ...(signal === undefined ? {} : { signal }),
  }).then((r) => r.items);
};

export interface PointLabel {
  readonly label: string;
  readonly name: string | null;
  readonly area: string;
  readonly inGrenada: boolean;
}

export const labelPoint = (lat: number, lng: number, signal?: AbortSignal): Promise<PointLabel> =>
  api<PointLabel>('GET', `/places/reverse?lat=${String(lat)}&lng=${String(lng)}`, undefined, {
    ...(signal === undefined ? {} : { signal }),
  });

/** What to write under a search result: "Beach in Grand Anse", "Street in Gouyave". */
export function describePlace(place: Place): string {
  const what = place.category === '' ? '' : place.category;
  if (what !== '' && place.area !== '' && place.area !== place.name)
    return `${what} in ${place.area}`;
  if (what !== '') return what;
  return place.area;
}

export const placeToSpot = (place: Place): Spot => ({
  label:
    place.area !== '' && place.kind !== 'place' && place.kind !== 'address'
      ? `${place.name}, ${place.area}`
      : place.name,
  lat: place.lat,
  lng: place.lng,
  source: 'search',
});
