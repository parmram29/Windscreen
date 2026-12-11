/** WGS84 coordinate in decimal degrees. */
export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/**
 * Padded bounding box around mainland Grenada, Carriacou and Petite Martinique.
 * Coordinates outside it cannot belong to a trip in the service area and are rejected early.
 */
export const SERVICE_AREA = Object.freeze({
  minLat: 11.95,
  maxLat: 12.6,
  minLng: -61.85,
  maxLng: -61.35,
});

export function isValidLatLng(p: LatLng): boolean {
  return (
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    p.lat >= -90 &&
    p.lat <= 90 &&
    p.lng >= -180 &&
    p.lng <= 180
  );
}

export function isInServiceArea(p: LatLng): boolean {
  return (
    isValidLatLng(p) &&
    p.lat >= SERVICE_AREA.minLat &&
    p.lat <= SERVICE_AREA.maxLat &&
    p.lng >= SERVICE_AREA.minLng &&
    p.lng <= SERVICE_AREA.maxLng
  );
}

/** Great-circle distance in metres (haversine formula). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface PolylineHit {
  /** Closest point on the line to the query point. */
  readonly point: LatLng;
  /** Distance from the query point to `point`, in metres. */
  readonly distanceMeters: number;
  /** Distance along the line from its first vertex to `point`, in metres. */
  readonly alongMeters: number;
}

/**
 * Finds the closest point on a polyline (for example a bus route's shape) to `p`.
 *
 * Each segment is projected onto a flat plane centred on `p`. Over the few kilometres that matter
 * for walking to a road, the projection error is far below phone GPS accuracy.
 */
export function nearestPointOnPolyline(p: LatLng, line: readonly LatLng[]): PolylineHit | null {
  const first = line[0];
  if (first === undefined) return null;

  const cosLat = Math.cos(toRad(p.lat));
  const toXY = (q: LatLng): readonly [number, number] => [
    toRad(q.lng - p.lng) * cosLat * EARTH_RADIUS_M,
    toRad(q.lat - p.lat) * EARTH_RADIUS_M,
  ];

  let best: PolylineHit = {
    point: first,
    distanceMeters: distanceMeters(p, first),
    alongMeters: 0,
  };
  let travelled = 0;

  for (let i = 0; i + 1 < line.length; i += 1) {
    const a = line[i] as LatLng;
    const b = line[i + 1] as LatLng;
    const [ax, ay] = toXY(a);
    const [bx, by] = toXY(b);
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq));
    const point: LatLng = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    const d = distanceMeters(p, point);
    const segmentLength = distanceMeters(a, b);

    if (d < best.distanceMeters) {
      best = { point, distanceMeters: d, alongMeters: travelled + segmentLength * t };
    }
    travelled += segmentLength;
  }
  return best;
}

export function polylineLengthMeters(line: readonly LatLng[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i += 1) {
    total += distanceMeters(line[i - 1] as LatLng, line[i] as LatLng);
  }
  return total;
}
