import { distanceMeters, type LatLng } from '../geo/geo.ts';
import type { TaxiTier } from '../taxi/tiers.ts';

/**
 * Which drivers are on the road and available, and what a rider may see of them (docs/adr/0013).
 * A driver is "online" while their phone keeps sending a position; when it stops, they drop off the
 * map by themselves. Riders see a blurred position and a tier, never who the driver is.
 */
export const PRESENCE_POLICY = Object.freeze({
  /** A position older than this is ignored, so a driver whose phone died is not shown. */
  staleAfterSeconds: 45,
  /** How far from the rider a driver can be and still be listed. */
  nearbyRadiusMeters: 8_000,
  /** The most drivers the map shows at once. */
  maxNearby: 30,
  /** Riders see positions rounded to this many degrees: about 110 m. */
  publicGridDegrees: 0.001,
  /** An unanswered request is withdrawn after this long, so it never lingers on drivers' screens. */
  requestLifetimeMinutes: 10,
});

export function isPresenceFresh(updatedAt: Date, now: Date): boolean {
  return now.getTime() - updatedAt.getTime() <= PRESENCE_POLICY.staleAfterSeconds * 1_000;
}

/** The position riders may see: snapped to a grid so the exact road and house are not shown. */
export function blurPosition(point: LatLng): LatLng {
  const g = PRESENCE_POLICY.publicGridDegrees;
  const snap = (n: number): number => Math.round(Math.round(n / g) * g * 1e6) / 1e6;
  return { lat: snap(point.lat), lng: snap(point.lng) };
}

/**
 * About how many minutes a car takes to cover `meters` of straight line. Roads wind, so the
 * distance is stretched by 1.4 and the car is taken to average 25 km/h on island roads. It is an
 * estimate, shown as "about", and never a promise.
 */
export function estimatePickupMinutes(meters: number): number {
  const roadMeters = meters * 1.4;
  return Math.max(1, Math.ceil(roadMeters / ((25 * 1_000) / 60)));
}

export interface PresentDriver {
  readonly position: LatLng;
  readonly tier: TaxiTier;
}

export interface NearbyDriver {
  readonly position: LatLng;
  readonly tier: TaxiTier;
  readonly minutesAway: number;
}

/** The closest drivers to `from`, nearest first, with positions blurred for riders. */
export function nearbyDrivers(
  drivers: readonly PresentDriver[],
  from: LatLng,
  radiusMeters: number = PRESENCE_POLICY.nearbyRadiusMeters,
  limit: number = PRESENCE_POLICY.maxNearby,
): NearbyDriver[] {
  return drivers
    .map((d) => ({ d, meters: distanceMeters(from, d.position) }))
    .filter((x) => x.meters <= radiusMeters)
    .sort((a, b) => a.meters - b.meters)
    .slice(0, limit)
    .map(({ d, meters }) => ({
      position: blurPosition(d.position),
      tier: d.tier,
      minutesAway: estimatePickupMinutes(meters),
    }));
}

/** For each tier: how many cars are close and how soon the nearest could arrive. */
export function summariseByTier(
  nearby: readonly NearbyDriver[],
  tiers: readonly TaxiTier[],
): Record<TaxiTier, { count: number; minutesAway: number | null }> {
  return Object.fromEntries(
    tiers.map((tier) => {
      const mine = nearby.filter((d) => d.tier === tier);
      return [
        tier,
        {
          count: mine.length,
          minutesAway: mine.length === 0 ? null : Math.min(...mine.map((d) => d.minutesAway)),
        },
      ];
    }),
  ) as Record<TaxiTier, { count: number; minutesAway: number | null }>;
}
