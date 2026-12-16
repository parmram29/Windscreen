import { api } from './api-client.ts';

export type Tier = 'standard' | 'xl' | 'deluxe';
export const TIERS: readonly Tier[] = ['standard', 'xl', 'deluxe'];
export type RideStatus =
  'requested' | 'accepted' | 'arrived' | 'in_progress' | 'completed' | 'cancelled';

export interface Point {
  readonly lat: number;
  readonly lng: number;
}

export interface Money {
  readonly cents: number;
  readonly currency: 'XCD';
  readonly formatted: string;
}

export interface NearbyCar {
  readonly position: Point;
  readonly tier: Tier;
  readonly minutesAway: number;
}

export interface Nearby {
  readonly drivers: NearbyCar[];
  readonly byTier: Record<Tier, { count: number; minutesAway: number | null }>;
}

export const getNearby = (p: Point, signal?: AbortSignal): Promise<Nearby> =>
  api<Nearby>('GET', `/drivers/nearby?lat=${String(p.lat)}&lng=${String(p.lng)}`, undefined, {
    ...(signal === undefined ? {} : { signal }),
  });

export interface TaxiOption {
  readonly tier: Tier;
  readonly label: string;
  readonly passengerSeats: number;
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  readonly estimateSource: 'road-routing' | 'straight-line';
  readonly quote: { readonly total: Money } | null;
  readonly notPriced: { readonly reason: string } | null;
}

export const getTaxiQuotes = (
  pickup: Point,
  dropoff: Point,
  passengers: number,
  signal?: AbortSignal,
): Promise<TaxiOption[]> =>
  api<{ options: TaxiOption[] }>(
    'POST',
    '/taxi/quotes',
    { pickup, dropoff, options: { passengers } },
    { ...(signal === undefined ? {} : { signal }) },
  ).then((r) => r.options);

export interface Ride {
  readonly id: string;
  readonly yourRole: 'rider' | 'driver';
  readonly status: RideStatus;
  readonly tier: Tier;
  readonly pickup: Point;
  readonly dropoff: Point;
  readonly passengers: number;
  readonly quote: {
    readonly total: Money;
    readonly driverReceives: Money;
    readonly distanceMeters: number;
    readonly durationSeconds: number;
    readonly estimateSource: 'road-routing' | 'straight-line';
  };
  /** Shown to the rider only, until the ride starts. */
  readonly pin: string | null;
  readonly vehicle: {
    readonly make: string;
    readonly model: string;
    readonly plateNumber: string;
    readonly tier: Tier;
  } | null;
  readonly counterpartPosition: (Point & { readonly recordedAt: string }) | null;
  readonly requestedAt: string;
  readonly cancelledBy: 'rider' | 'driver' | null;
}

const newKey = (): string => crypto.randomUUID().replace(/-/g, '');

/**
 * Books a ride. The key makes a retry on a bad connection return the same ride instead of booking
 * twice, so keep one per tap of the button.
 */
export const requestRide = (
  input: { pickup: Point; dropoff: Point; tier: Tier; passengers: number },
  key: string = newKey(),
): Promise<Ride> =>
  api<Ride>(
    'POST',
    '/rides',
    {
      pickup: { lat: input.pickup.lat, lng: input.pickup.lng },
      dropoff: { lat: input.dropoff.lat, lng: input.dropoff.lng },
      tier: input.tier,
      options: { passengers: input.passengers },
    },
    { headers: { 'idempotency-key': key } },
  );

export const currentRide = (): Promise<Ride | null> =>
  api<{ ride: Ride | null }>('GET', '/rides/current').then((r) => r.ride);

export const getRide = (id: string): Promise<Ride> => api<Ride>('GET', `/rides/${id}`);

export const cancelRide = (id: string, reason?: string): Promise<Ride> =>
  api<Ride>('POST', `/rides/${id}/cancel`, reason === undefined ? {} : { reason });

export const rideStep = (id: string, step: 'accept' | 'arrive' | 'complete'): Promise<Ride> =>
  api<Ride>('POST', `/rides/${id}/${step}`);

export const startRide = (id: string, pin: string): Promise<Ride> =>
  api<Ride>('POST', `/rides/${id}/start`, { pin });

export const sendRideLocation = (
  id: string,
  p: Point & { accuracyMeters?: number },
): Promise<void> => api<void>('PUT', `/rides/${id}/location`, p);

export const shareRide = (id: string): Promise<{ token: string; expiresAt: string }> =>
  api<{ token: string; expiresAt: string }>('POST', `/rides/${id}/shares`);

export interface OpenRequest {
  readonly id: string;
  readonly tier: Tier;
  readonly pickup: Point;
  readonly dropoff: Point;
  readonly passengers: number;
  readonly pets: boolean;
  readonly quote: {
    readonly driverReceives: Money;
    readonly distanceMeters: number;
    readonly durationSeconds: number;
  };
  readonly requestedAt: string;
}

export const openRequests = (): Promise<OpenRequest[]> =>
  api<{ items: OpenRequest[] }>('GET', '/driver/ride-requests').then((r) => r.items);

export const reportPresence = (p: Point): Promise<void> => api<void>('PUT', '/driver/presence', p);
export const goOffline = (): Promise<void> => api<void>('DELETE', '/driver/presence');
export const getPresence = (): Promise<{ online: boolean; position: Point | null }> =>
  api('GET', '/driver/presence');

/** Straight-line metres between two points, for "how far is the pick-up" on a driver's screen. */
export function metresBetween(a: Point, b: Point): number {
  const R = 6_371_000;
  const rad = (d: number): number => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const GRENADA_CENTRE: Point = { lat: 12.0561, lng: -61.7488 };
