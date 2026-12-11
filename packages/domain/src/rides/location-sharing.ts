import type { RideRole, RideStatus } from './ride.ts';

/**
 * Who may see whose live location, and when. Positions are shared only while a ride is under
 * way and only with the other person in it (or a contact the rider chose), and they are deleted
 * when the ride ends. See docs/adr/0007.
 *
 * - The driver's position is visible to the rider from acceptance until the ride ends, so the
 *   rider can watch the car arrive and follow the route.
 * - The rider's position is visible to the driver only until pick-up, to find them. After the
 *   rider is in the car their phone's position adds nothing and is not shared.
 */
const DRIVER_VISIBLE: ReadonlySet<RideStatus> = new Set(['accepted', 'arrived', 'in_progress']);
const RIDER_VISIBLE: ReadonlySet<RideStatus> = new Set(['accepted', 'arrived']);

export const LOCATION_POLICY = Object.freeze({
  /** Positions older than this are hidden rather than shown as if current. */
  maxAgeSeconds: 120,
  /** Share links a rider may hand out per ride. */
  maxSharesPerRide: 3,
});

/** Whether `role` may send its position for a ride in `status`. */
export function canSendLocation(role: RideRole, status: RideStatus): boolean {
  return role === 'driver' ? DRIVER_VISIBLE.has(status) : RIDER_VISIBLE.has(status);
}

/** The role whose position a participant sees: always the other person in the ride. */
export function counterpartOf(role: RideRole): RideRole {
  return role === 'rider' ? 'driver' : 'rider';
}

/** Whether a contact holding a share link may see the driver's position right now. */
export function canShareSeeDriver(status: RideStatus): boolean {
  return DRIVER_VISIBLE.has(status);
}

export function isFresh(recordedAt: Date, now: Date): boolean {
  return now.getTime() - recordedAt.getTime() <= LOCATION_POLICY.maxAgeSeconds * 1_000;
}
