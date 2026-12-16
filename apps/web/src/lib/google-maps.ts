/**
 * Google Maps for the Taxi app, when a key is configured. Google's Places terms do not allow its
 * place data on a map that is not a Google map, so search and the map switch together: with a key
 * the Taxi app uses Google for both; without one it uses OpenStreetMap for both. The Bus app
 * always uses OpenStreetMap. See docs/adr/0014-google-places-for-taxi.md.
 */
import type { Point } from './ride-api.ts';

/** A browser key, restricted by website address and by API at Google (it is visible to anyone). */
export const GOOGLE_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? '';
export const googleEnabled = GOOGLE_KEY !== '';
/** Advanced markers need a map id. Google's demo id works for development only. */
export const GOOGLE_MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? 'DEMO_MAP_ID';

let loading: Promise<void> | null = null;

function injectScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      key: GOOGLE_KEY,
      v: 'weekly',
      loading: 'async',
      region: 'GD',
    });
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.onload = () => {
      resolve();
    };
    script.onerror = () => {
      loading = null;
      reject(new Error('Google Maps did not load'));
    };
    document.head.appendChild(script);
  });
}

/** Loads the Maps JavaScript API once, however many components ask. */
export function loadGoogle(): Promise<void> {
  if (!googleEnabled) return Promise.reject(new Error('No Google Maps key is configured'));
  loading ??= injectScript();
  return loading;
}

export async function mapsLibrary(): Promise<google.maps.MapsLibrary> {
  await loadGoogle();
  return google.maps.importLibrary('maps');
}
export async function markerLibrary(): Promise<google.maps.MarkerLibrary> {
  await loadGoogle();
  return google.maps.importLibrary('marker');
}
export async function placesLibrary(): Promise<google.maps.PlacesLibrary> {
  await loadGoogle();
  return google.maps.importLibrary('places');
}
export async function geocodingLibrary(): Promise<google.maps.GeocodingLibrary> {
  await loadGoogle();
  return google.maps.importLibrary('geocoding');
}

export interface GoogleSuggestion {
  readonly key: string;
  readonly title: string;
  readonly note: string;
  /** Looks up the coordinates of the one the person picked. This also ends the billing session. */
  readonly resolve: () => Promise<{ label: string; lat: number; lng: number }>;
}

let token: google.maps.places.AutocompleteSessionToken | null = null;

/**
 * Suggestions for what has been typed, limited to Grenada and leaning toward the rider. One session
 * token covers the typing and the final pick, which is how Google bills it as a single search.
 */
export async function googleSuggestions(
  input: string,
  near: Point | null,
): Promise<GoogleSuggestion[]> {
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await placesLibrary();
  token ??= new AutocompleteSessionToken();
  const request: google.maps.places.AutocompleteRequest = {
    input,
    sessionToken: token,
    includedRegionCodes: ['gd'],
    region: 'gd',
    ...(near === null
      ? {}
      : { locationBias: { center: { lat: near.lat, lng: near.lng }, radius: 15_000 } }),
  };
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
  const out: GoogleSuggestion[] = [];
  for (const s of suggestions) {
    const prediction = s.placePrediction;
    if (prediction === null) continue;
    out.push({
      key: prediction.placeId,
      title: prediction.mainText?.text ?? prediction.text.text,
      note: prediction.secondaryText?.text ?? '',
      resolve: async () => {
        const place = prediction.toPlace();
        await place.fetchFields({ fields: ['location', 'displayName', 'formattedAddress'] });
        token = null;
        const location = place.location;
        if (location === null || location === undefined)
          throw new Error('That place has no position');
        return {
          label: prediction.mainText?.text ?? place.displayName ?? prediction.text.text,
          lat: location.lat(),
          lng: location.lng(),
        };
      },
    });
  }
  return out;
}

/** The street or place Google names for a point, for the pin; null when it has no good name. */
export async function googleLabel(point: Point): Promise<string | null> {
  const { Geocoder } = await geocodingLibrary();
  const { results } = await new Geocoder().geocode({ location: point });
  const good = results.find((r) =>
    r.types.some((t) =>
      [
        'street_address',
        'route',
        'premise',
        'point_of_interest',
        'neighborhood',
        'sublocality',
        'locality',
      ].includes(t),
    ),
  );
  const first = good?.address_components[0]?.long_name;
  const area = good?.address_components.find((c) => c.types.includes('locality'))?.long_name;
  if (first === undefined) return null;
  return area !== undefined && area !== first ? `${first}, ${area}` : first;
}
