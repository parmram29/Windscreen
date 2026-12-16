import {
  nearestArea,
  nearestPlace,
  isInServiceArea,
  searchPlaces,
  distanceMeters,
  type LatLng,
  type PlaceHit,
  type PlaceEntry,
  type PlaceIndex,
} from '@windscreen/domain';

/** An outside address lookup, tried only when the local index has too few answers. */
export interface Geocoder {
  search(query: string, limit: number): Promise<PlaceEntry[]>;
}

export interface PlaceLabel {
  /** What to show for a point: "Church Street, Fort George", "Near Grand Anse" or "Dropped pin". */
  readonly label: string;
  readonly name: string | null;
  readonly area: string;
  readonly inGrenada: boolean;
}

export interface PlaceServiceDeps {
  readonly index: PlaceIndex;
  readonly geocoder?: Geocoder | undefined;
}

/**
 * Finds places by name and names points on the map. Searching never needs an account, so the
 * booking screen can offer it before sign-in. Results come from the local OpenStreetMap index; an
 * address server, when configured, adds what the index does not hold.
 */
export class PlaceService {
  readonly #deps: PlaceServiceDeps;

  public constructor(deps: PlaceServiceDeps) {
    this.#deps = deps;
  }

  public async search(query: string, near: LatLng | undefined, limit: number): Promise<PlaceHit[]> {
    const local = searchPlaces(this.#deps.index, query, {
      ...(near === undefined ? {} : { near }),
      limit,
    });
    const geocoder = this.#deps.geocoder;
    if (geocoder === undefined || local.length >= limit || query.trim().length < 3) return local;

    const outside = await geocoder.search(query, limit - local.length);
    const merged = [...local];
    for (const entry of outside) {
      const twin = merged.some(
        (hit) =>
          hit.name.toLowerCase() === entry.name.toLowerCase() && distanceMeters(hit, entry) < 300,
      );
      if (twin) continue;
      merged.push({
        ...entry,
        distanceMeters: near === undefined ? null : Math.round(distanceMeters(near, entry)),
      });
    }
    return merged.slice(0, limit);
  }

  public reverse(point: LatLng): PlaceLabel {
    if (!isInServiceArea(point)) {
      return { label: 'Outside Grenada', name: null, area: '', inGrenada: false };
    }
    const hit = nearestPlace(this.#deps.index, point);
    const area =
      hit?.area !== undefined && hit.area !== '' ? hit.area : nearestArea(this.#deps.index, point);
    if (hit !== null) {
      return {
        label: area === '' || area === hit.name ? hit.name : `${hit.name}, ${area}`,
        name: hit.name,
        area,
        inGrenada: true,
      };
    }
    return {
      label: area === '' ? 'Dropped pin' : `Near ${area}`,
      name: null,
      area,
      inGrenada: true,
    };
  }
}
