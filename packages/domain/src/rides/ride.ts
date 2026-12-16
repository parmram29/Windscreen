import { err, ok, type Result } from '../shared/result.ts';

/**
 * The life of a booked taxi ride as a state machine. Every change goes through `applyRideCommand`,
 * which checks both the current state and who is asking, so no endpoint can skip a step or act
 * on someone else's ride.
 *
 *   requested ─accept─▶ accepted ─arrive─▶ arrived ─start (PIN)─▶ in_progress ─complete─▶ completed
 *       │                  │                  │
 *       └──────────────────┴──── cancel ──────┴──▶ cancelled
 *
 * Picking up (arrive, start) needs a driver in good standing at that moment, not only when they
 * accepted, so a driver suspended in between cannot collect the rider. Either person may end a
 * ride in progress: a rider whose driver's phone dies or who leaves the car is never stuck in
 * a ride that keeps sharing their trip and blocks their next booking.
 */
export const RIDE_STATUSES = [
  'requested',
  'accepted',
  'arrived',
  'in_progress',
  'completed',
  'cancelled',
] as const;
export type RideStatus = (typeof RIDE_STATUSES)[number];

/** Rides still under way. A rider or driver may have only one of these at a time. */
export const ACTIVE_RIDE_STATUSES: ReadonlySet<RideStatus> = new Set([
  'requested',
  'accepted',
  'arrived',
  'in_progress',
]);

export type RideRole = 'rider' | 'driver';

export interface RideActor {
  readonly userId: string;
  /** True when the caller is an approved driver in good standing. */
  readonly isActiveDriver: boolean;
}

export interface RideState {
  readonly riderId: string;
  readonly driverId: string | null;
  readonly status: RideStatus;
  readonly pinAttempts: number;
}

export type RideCommand =
  | { readonly type: 'accept' }
  | { readonly type: 'arrive' }
  | { readonly type: 'start'; readonly pinMatches: boolean }
  | { readonly type: 'complete' }
  | { readonly type: 'cancel' };

export interface RidePolicy {
  /** Wrong PINs allowed before the ride can no longer be started and must be cancelled. */
  readonly maxPinAttempts: number;
}

export const DEFAULT_RIDE_POLICY: RidePolicy = Object.freeze({ maxPinAttempts: 5 });

export interface RideChange {
  readonly status: RideStatus;
  readonly driverId: string | null;
  readonly pinAttempts: number;
  /** Who made the change, for the record. */
  readonly by: RideRole;
}

export type RideRefusal =
  | { readonly code: 'NOT_PARTICIPANT' }
  /** The caller is this ride's driver but is not in good standing, so may not pick up. */
  | { readonly code: 'DRIVER_NOT_ACTIVE' }
  | { readonly code: 'INVALID_TRANSITION'; readonly from: RideStatus }
  | { readonly code: 'WRONG_PIN'; readonly pinAttempts: number; readonly attemptsLeft: number }
  | { readonly code: 'PIN_LOCKED' };

/** The caller's part in this ride, or null when they have none. */
export function roleInRide(ride: RideState, userId: string): RideRole | null {
  if (ride.riderId === userId) return 'rider';
  if (ride.driverId !== null && ride.driverId === userId) return 'driver';
  return null;
}

const CANCELLABLE: ReadonlySet<RideStatus> = new Set(['requested', 'accepted', 'arrived']);

export function applyRideCommand(
  ride: RideState,
  actor: RideActor,
  command: RideCommand,
  policy: RidePolicy = DEFAULT_RIDE_POLICY,
): Result<RideChange, RideRefusal> {
  const role = roleInRide(ride, actor.userId);
  const invalid = err({ code: 'INVALID_TRANSITION', from: ride.status } as const);
  const notParticipant = err({ code: 'NOT_PARTICIPANT' } as const);

  switch (command.type) {
    case 'accept':
      // Any driver in good standing may accept an open ride, except on their own request.
      if (!actor.isActiveDriver || ride.riderId === actor.userId) return notParticipant;
      if (ride.status !== 'requested') return invalid;
      return ok({ ...ride, status: 'accepted', driverId: actor.userId, by: 'driver' });

    case 'arrive':
      if (role !== 'driver') return notParticipant;
      if (ride.status !== 'accepted') return invalid;
      if (!actor.isActiveDriver) return err({ code: 'DRIVER_NOT_ACTIVE' });
      return ok({ ...ride, status: 'arrived', by: 'driver' });

    case 'start': {
      if (role !== 'driver') return notParticipant;
      if (ride.status !== 'arrived') return invalid;
      if (!actor.isActiveDriver) return err({ code: 'DRIVER_NOT_ACTIVE' });
      if (ride.pinAttempts >= policy.maxPinAttempts) return err({ code: 'PIN_LOCKED' });
      if (!command.pinMatches) {
        const pinAttempts = ride.pinAttempts + 1;
        return err({
          code: 'WRONG_PIN',
          pinAttempts,
          attemptsLeft: Math.max(0, policy.maxPinAttempts - pinAttempts),
        });
      }
      return ok({ ...ride, status: 'in_progress', by: 'driver' });
    }

    case 'complete':
      // A suspended driver may still finish a ride already under way: stopping mid-trip would
      // leave the rider stranded.
      if (role === null) return notParticipant;
      if (ride.status !== 'in_progress') return invalid;
      return ok({ ...ride, status: 'completed', by: role });

    case 'cancel':
      if (role === null) return notParticipant;
      // Once the rider is in the car the ride is ended with 'complete', not cancelled.
      if (!CANCELLABLE.has(ride.status)) return invalid;
      return ok({ ...ride, status: 'cancelled', by: role });
  }
}

/** A ride start PIN is four digits. */
export function isValidRidePin(pin: string): boolean {
  return /^[0-9]{4}$/.test(pin);
}
