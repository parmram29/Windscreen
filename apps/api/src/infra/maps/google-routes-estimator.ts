import {
  straightLineEstimator,
  type LatLng,
  type TravelEstimate,
  type TravelEstimator,
} from '@windscreen/domain';
import type { FastifyBaseLogger } from 'fastify';

const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TIMEOUT_MS = 3_000;

export interface GoogleRoutesOptions {
  readonly apiKey: string;
  readonly logger: FastifyBaseLogger;
  /** Injected so tests never reach the network. */
  readonly fetch?: typeof globalThis.fetch;
}

/**
 * Driving distance and time from the Google Routes API.
 *
 * The key stays on the server and is sent in a header, never in a URL that could be logged.
 * The field mask asks only for the two numbers used, which keeps the billed SKU at its lowest.
 * Any failure falls back to the straight-line estimate, which the response labels as such, so a
 * Google outage slows nothing down and never blocks a search.
 */
export class GoogleRoutesEstimator implements TravelEstimator {
  readonly #options: GoogleRoutesOptions;

  public constructor(options: GoogleRoutesOptions) {
    this.#options = options;
  }

  public async estimate(from: LatLng, to: LatLng): Promise<TravelEstimate> {
    const doFetch = this.#options.fetch ?? globalThis.fetch;
    try {
      const response = await doFetch(ENDPOINT, {
        method: 'POST',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.#options.apiKey,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
          destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_UNAWARE',
        }),
      });
      if (!response.ok) throw new Error(`Routes API answered ${String(response.status)}`);

      const body = (await response.json()) as {
        routes?: { distanceMeters?: number; duration?: string }[];
      };
      const route = body.routes?.[0];
      const seconds = Number.parseInt(route?.duration ?? '', 10);
      if (route?.distanceMeters === undefined || !Number.isFinite(seconds)) {
        throw new Error('Routes API returned no route');
      }
      return {
        distanceMeters: route.distanceMeters,
        durationSeconds: seconds,
        source: 'road-routing',
      };
    } catch (error) {
      this.#options.logger.warn(
        { err: error },
        'road routing failed; using straight-line estimate',
      );
      return straightLineEstimator.estimate(from, to);
    }
  }
}
