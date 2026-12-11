import { distanceMeters, type LatLng } from '../geo/geo.ts';

export interface TravelEstimate {
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  /** Where the figure came from, so the app can say how far to trust it. */
  readonly source: 'road-routing' | 'straight-line';
}

/**
 * Port for driving distance and time between two points. The API provides a road-routing
 * adapter; the straight-line estimator below is the offline fallback and the test double.
 */
export interface TravelEstimator {
  estimate(from: LatLng, to: LatLng): Promise<TravelEstimate>;
}

/**
 * Grenada's roads wind, so a straight line understates the drive. These factors are a rough
 * fallback only and are labelled as such wherever they are shown.
 */
const ROAD_DETOUR_FACTOR = 1.4;
const AVERAGE_SPEED_KMH = 30;

export const straightLineEstimator: TravelEstimator = {
  estimate(from: LatLng, to: LatLng): Promise<TravelEstimate> {
    const meters = distanceMeters(from, to) * ROAD_DETOUR_FACTOR;
    return Promise.resolve({
      distanceMeters: Math.round(meters),
      durationSeconds: Math.round((meters / 1000 / AVERAGE_SPEED_KMH) * 3600),
      source: 'straight-line',
    });
  },
};
