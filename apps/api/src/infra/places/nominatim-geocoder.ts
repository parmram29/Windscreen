import { isInServiceArea, SERVICE_AREA, type PlaceEntry } from '@windscreen/domain';
import { z } from 'zod';
import type { Geocoder } from '../../modules/places/places.service.ts';

const Answer = z.array(
  z.object({
    lat: z.coerce.number(),
    lon: z.coerce.number(),
    name: z.string().optional(),
    display_name: z.string(),
    type: z.string().optional(),
    category: z.string().optional(),
  }),
);

export interface NominatimOptions {
  /** Base address of a Nominatim-compatible server, for example one you run yourself. */
  readonly baseUrl: string;
  readonly userAgent: string;
  readonly timeoutMs?: number;
  readonly fetch?: typeof fetch;
}

/**
 * Looks up addresses on a Nominatim-compatible server, limited to Grenada. Use your own server or
 * a paid provider: the public openstreetmap.org instance forbids autocomplete and heavy use
 * (operations.osmfoundation.org/policies/nominatim). A failure or slow answer returns nothing, so
 * search still works from the local index.
 */
export class NominatimGeocoder implements Geocoder {
  readonly #options: NominatimOptions;

  public constructor(options: NominatimOptions) {
    this.#options = options;
  }

  public async search(query: string, limit: number): Promise<PlaceEntry[]> {
    const { minLat, minLng, maxLat, maxLng } = SERVICE_AREA;
    const url = new URL('search', this.#options.baseUrl.replace(/\/?$/, '/'));
    url.search = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      limit: String(limit),
      countrycodes: 'gd',
      viewbox: `${String(minLng)},${String(maxLat)},${String(maxLng)},${String(minLat)}`,
      bounded: '1',
    }).toString();
    try {
      const response = await (this.#options.fetch ?? fetch)(url, {
        headers: { 'user-agent': this.#options.userAgent, accept: 'application/json' },
        signal: AbortSignal.timeout(this.#options.timeoutMs ?? 2_000),
      });
      if (!response.ok) return [];
      return Answer.parse(await response.json())
        .filter((r) => isInServiceArea({ lat: r.lat, lng: r.lon }))
        .map((r): PlaceEntry => {
          const parts = r.display_name.split(',').map((part) => part.trim());
          return {
            name: r.name !== undefined && r.name !== '' ? r.name : (parts[0] ?? r.display_name),
            kind: 'address',
            category: (r.type ?? r.category ?? 'Address').replace(/_/g, ' '),
            lat: r.lat,
            lng: r.lon,
            area: parts[1] ?? '',
          };
        });
    } catch {
      return [];
    }
  }
}
