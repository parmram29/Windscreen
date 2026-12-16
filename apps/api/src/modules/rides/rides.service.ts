import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  ACTIVE_RIDE_STATUSES,
  applyRideCommand,
  canSendLocation,
  canShareSeeDriver,
  counterpartOf,
  DEFAULT_RIDE_POLICY,
  DomainError,
  isFresh,
  isInServiceArea,
  PRESENCE_POLICY,
  LOCATION_POLICY,
  quoteTrip,
  roleInRide,
  validateBookingOptions,
  type LatLng,
  type RideCommand,
  type RidePolicy,
  type RideRole,
  type TaxiPricing,
  type TaxiTier,
  type TravelEstimator,
} from '@windscreen/domain';
import type { Principal } from '../../http/plugins/auth.ts';
import type { StoredRideOptions } from '../../infra/db/schema.ts';
import type { AuditLog } from '../audit/audit.service.ts';
import type {
  DriverProfile,
  DriverProfileRepository,
} from '../drivers/driver-profiles.repository.ts';
import type { Position, RidePatch, RideRepository, StoredRide } from './rides.repository.ts';

export interface RideServiceDeps {
  readonly rides: RideRepository;
  readonly profiles: DriverProfileRepository;
  readonly estimator: TravelEstimator;
  readonly pricing: TaxiPricing;
  readonly audit: AuditLog;
  readonly policy?: RidePolicy;
  readonly now: () => Date;
}

export interface RideRequest {
  readonly pickup: LatLng;
  readonly dropoff: LatLng;
  readonly tier: TaxiTier;
  readonly options: StoredRideOptions;
}

/** A ride as one participant may see it. */
export interface RideForParticipant {
  readonly ride: StoredRide;
  readonly role: RideRole;
  readonly driver: DriverProfile | null;
  /** The other person's latest position, when sharing is on and it is recent. */
  readonly counterpartPosition: Position | null;
}

export interface SharedRide {
  readonly ride: StoredRide;
  readonly driver: DriverProfile | null;
  readonly driverPosition: Position | null;
}

/** Share links stop working after this long even if the ride is somehow still open. */
const SHARE_LINK_HOURS = 12;

/**
 * Booking and running a taxi ride. Every change goes through the domain state machine, is
 * written with an optimistic version check, and is recorded in the audit log.
 */
export class RideService {
  readonly #deps: RideServiceDeps;
  readonly #policy: RidePolicy;

  public constructor(deps: RideServiceDeps) {
    this.#deps = deps;
    this.#policy = deps.policy ?? DEFAULT_RIDE_POLICY;
  }

  /**
   * Books a ride. The Idempotency-Key makes a retried request return the ride it already made
   * instead of booking twice; reusing a key for a different request is refused.
   */
  public async request(
    principal: Principal,
    request: RideRequest,
    idempotencyKey: string,
    requestId: string,
  ): Promise<{ ride: StoredRide; replayed: boolean }> {
    const requestHash = hashRequest(request);
    const earlier = await this.#replay(principal.userId, idempotencyKey, requestHash);
    if (earlier !== null) return { ride: earlier, replayed: true };

    for (const [label, point] of [
      ['pick-up', request.pickup],
      ['drop-off', request.dropoff],
    ] as const) {
      if (!isInServiceArea(point)) {
        throw new DomainError('OUT_OF_SERVICE_AREA', `The ${label} is outside Grenada`, {
          violations: [
            { path: label === 'pick-up' ? 'pickup' : 'dropoff', message: 'Outside Grenada' },
          ],
        });
      }
    }
    const violations = validateBookingOptions(request.tier, request.options, this.#deps.now());
    if (violations.length > 0) {
      throw new DomainError('INVALID_BOOKING_OPTIONS', 'Some booking options need changing', {
        violations,
      });
    }

    const estimate = await this.#deps.estimator.estimate(request.pickup, request.dropoff);
    const priced = quoteTrip(this.#deps.pricing, request.tier, estimate, request.options);
    if (!priced.ok) {
      throw new DomainError('NOT_PRICED', 'Taxi fares are not set yet, so rides cannot be booked', {
        violations: priced.error.missing.map((name) => ({ path: name, message: 'Not set' })),
      });
    }
    const quote = priced.value;

    const created = await this.#deps.rides.create({
      riderId: principal.userId,
      tier: request.tier,
      pickupLat: request.pickup.lat,
      pickupLng: request.pickup.lng,
      dropoffLat: request.dropoff.lat,
      dropoffLng: request.dropoff.lng,
      options: request.options,
      quote: {
        lines: quote.lines.map((l) => ({ kind: l.kind, label: l.label, cents: l.amount.cents })),
        totalCents: quote.total.cents,
        commissionCents: quote.commission.cents,
        driverReceivesCents: quote.driverReceives.cents,
        shareCents: quote.shares.map((s) => s.cents),
        distanceMeters: estimate.distanceMeters,
        durationSeconds: estimate.durationSeconds,
        estimateSource: estimate.source,
      },
      pin: newPin(),
      idempotencyKey,
      requestHash,
      requestedAt: this.#deps.now(),
    });

    if (created.kind === 'unique_violation') {
      // Lost a race with a retry of the same request, or a ride is already under way.
      const raced = await this.#replay(principal.userId, idempotencyKey, requestHash);
      if (raced !== null) return { ride: raced, replayed: true };
      throw new DomainError('CONFLICT', 'You already have a ride under way');
    }

    await this.#audit(principal, 'ride.requested', created.ride.id, requestId, {
      tier: request.tier,
    });
    return { ride: created.ride, replayed: false };
  }

  public async get(principal: Principal, rideId: string): Promise<RideForParticipant> {
    const { ride, role } = await this.#participant(principal, rideId);
    const counterpart = counterpartOf(role);
    const position = canSendLocation(counterpart, ride.status)
      ? await this.#deps.rides.findPosition(ride.id, counterpart)
      : null;
    return {
      ride,
      role,
      driver: ride.driverId === null ? null : await this.#deps.profiles.find(ride.driverId),
      counterpartPosition:
        position !== null && isFresh(position.recordedAt, this.#deps.now()) ? position : null,
    };
  }

  /** Open requests a driver in good standing can take: their own tier, oldest first. */
  public async openRequests(principal: Principal, limit: number): Promise<StoredRide[]> {
    const profile = await this.#activeDriver(principal);
    if (profile === null) {
      throw new DomainError(
        'NOT_ELIGIBLE',
        'Only approved drivers in good standing can take rides',
      );
    }
    const since = new Date(
      this.#deps.now().getTime() - PRESENCE_POLICY.requestLifetimeMinutes * 60_000,
    );
    return this.#deps.rides.listOpenRequests(profile.tier, since, limit);
  }

  /**
   * The ride this person is in right now, as rider or driver, or null. A request nobody took in the
   * time allowed is cancelled here, so a rider is never stuck waiting on one and can book again.
   */
  public async current(
    principal: Principal,
    requestId: string,
  ): Promise<RideForParticipant | null> {
    const ride = await this.#deps.rides.findActiveFor(principal.userId);
    if (ride === null) return null;
    const expiresAt = ride.requestedAt.getTime() + PRESENCE_POLICY.requestLifetimeMinutes * 60_000;
    if (
      ride.status === 'requested' &&
      ride.riderId === principal.userId &&
      this.#deps.now().getTime() > expiresAt
    ) {
      await this.act(
        principal,
        ride.id,
        { type: 'cancel', reason: 'No driver found in time' },
        requestId,
      );
      return null;
    }
    return this.get(principal, ride.id);
  }

  public async act(
    principal: Principal,
    rideId: string,
    command:
      | { readonly type: 'accept' | 'arrive' | 'complete' }
      | { readonly type: 'start'; readonly pin: string }
      | { readonly type: 'cancel'; readonly reason?: string | undefined },
    requestId: string,
  ): Promise<RideForParticipant> {
    const found = await this.#deps.rides.findById(rideId);
    if (found === null) throw notFound();

    const profile = await this.#activeDriver(principal);
    // A driver sees only requests for their own tier, so other tiers do not exist for them.
    const isActiveDriver =
      profile !== null && (command.type !== 'accept' || profile.tier === found.tier);

    let ride = found;
    let pinCorrect = false;
    if (
      command.type === 'start' &&
      found.status === 'arrived' &&
      roleInRide(found, principal.userId) === 'driver'
    ) {
      // The try is counted before the PIN is compared (see reservePinAttempt).
      const reserved = await this.#deps.rides.reservePinAttempt(
        found.id,
        principal.userId,
        this.#policy.maxPinAttempts,
      );
      if (reserved !== null) {
        ride = { ...reserved, pinAttempts: reserved.pinAttempts - 1 };
        pinCorrect = pinMatches(reserved.pin, command.pin);
      } else {
        // Another request changed the ride between the read and the count: it used the last
        // try, or started or cancelled the ride. Judge this request on the ride as it is now,
        // so the caller gets the true reason and the lock is recorded only once.
        ride = (await this.#deps.rides.findById(found.id)) ?? found;
      }
    }

    const domainCommand: RideCommand =
      command.type === 'start' ? { type: 'start', pinMatches: pinCorrect } : { type: command.type };
    const result = applyRideCommand(
      ride,
      { userId: principal.userId, isActiveDriver },
      domainCommand,
      this.#policy,
    );

    if (!result.ok) {
      const refusal = result.error;
      switch (refusal.code) {
        case 'NOT_PARTICIPANT':
          throw notFound();
        case 'DRIVER_NOT_ACTIVE':
          throw new DomainError(
            'NOT_ELIGIBLE',
            'Your driver account is suspended, so you cannot pick up riders. Cancel this ride so the rider can book another.',
          );
        case 'INVALID_TRANSITION':
          throw new DomainError(
            'INVALID_TRANSITION',
            `The ride is ${refusal.from.replace('_', ' ')}`,
          );
        case 'PIN_LOCKED':
          throw new DomainError('PIN_LOCKED', 'Too many wrong PINs; the ride must be cancelled');
        case 'WRONG_PIN': {
          await this.#audit(principal, 'ride.pin_rejected', ride.id, requestId, {
            attempts: refusal.pinAttempts,
          });
          if (refusal.attemptsLeft === 0) {
            await this.#audit(principal, 'ride.pin_locked', ride.id, requestId);
          }
          throw new DomainError(
            'WRONG_PIN',
            refusal.attemptsLeft === 0
              ? 'That PIN is not right, and no tries are left'
              : `That PIN is not right; ${String(refusal.attemptsLeft)} ${refusal.attemptsLeft === 1 ? 'try' : 'tries'} left`,
          );
        }
      }
    }

    const change = result.value;
    const now = this.#deps.now();
    const patch: RidePatch = {
      status: change.status,
      driverId: change.driverId,
      ...(change.status === 'accepted' ? { acceptedAt: now } : {}),
      ...(change.status === 'arrived' ? { arrivedAt: now } : {}),
      // The PIN has done its job once the ride starts, so it is not kept.
      ...(change.status === 'in_progress' ? { startedAt: now, pin: null } : {}),
      ...(change.status === 'completed' ? { completedAt: now, pin: null } : {}),
      ...(change.status === 'cancelled'
        ? {
            cancelledAt: now,
            cancelledBy: change.by,
            cancelReason: command.type === 'cancel' ? (command.reason ?? null) : null,
            pin: null,
          }
        : {}),
    };

    const written = await this.#deps.rides.transition(ride.id, ride.version, patch);
    if (written.kind === 'unique_violation') {
      throw new DomainError('CONFLICT', 'Finish your current ride before taking another');
    }
    if (written.kind === 'stale') {
      throw new DomainError('CONFLICT', 'The ride changed while you were acting; reload it');
    }
    await this.#audit(principal, `ride.${change.status}`, ride.id, requestId, { by: change.by });
    return this.get(principal, ride.id);
  }

  /** Stores the caller's latest position, only while the other person is meant to see it. */
  public async updateLocation(
    principal: Principal,
    rideId: string,
    position: {
      readonly lat: number;
      readonly lng: number;
      readonly accuracyMeters?: number | undefined;
    },
  ): Promise<void> {
    const { ride, role } = await this.#participant(principal, rideId);
    if (!canSendLocation(role, ride.status)) {
      throw new DomainError('INVALID_TRANSITION', 'Location sharing is off for this ride now');
    }
    // The server's clock, not the phone's, says how old a position is. The repository checks
    // the status again under a lock, in case the ride ended since it was read above.
    const saved = await this.#deps.rides.savePosition(ride.id, role, {
      lat: position.lat,
      lng: position.lng,
      accuracyMeters: position.accuracyMeters ?? null,
      recordedAt: this.#deps.now(),
    });
    if (!saved) {
      throw new DomainError('INVALID_TRANSITION', 'Location sharing is off for this ride now');
    }
  }

  /**
   * Makes a link the rider can send to someone they trust. The token is shown once; only its
   * hash is stored, and the link stops working when the ride ends.
   */
  public async share(
    principal: Principal,
    rideId: string,
    requestId: string,
  ): Promise<{ token: string; expiresAt: Date }> {
    const { ride, role } = await this.#participant(principal, rideId);
    if (role !== 'rider') throw notFound();
    if (!ACTIVE_RIDE_STATUSES.has(ride.status)) {
      throw new DomainError('INVALID_TRANSITION', 'This ride has ended');
    }
    const now = this.#deps.now();
    if (
      (await this.#deps.rides.countLiveShares(ride.id, now)) >= LOCATION_POLICY.maxSharesPerRide
    ) {
      throw new DomainError(
        'CONFLICT',
        `A ride can be shared with ${String(LOCATION_POLICY.maxSharesPerRide)} people at most`,
      );
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + SHARE_LINK_HOURS * 3_600_000);
    await this.#deps.rides.createShare(ride.id, hashToken(token), expiresAt);
    await this.#audit(principal, 'ride.shared', ride.id, requestId);
    return { token, expiresAt };
  }

  public async stopSharing(principal: Principal, rideId: string, requestId: string): Promise<void> {
    const { ride, role } = await this.#participant(principal, rideId);
    if (role !== 'rider') throw notFound();
    await this.#deps.rides.revokeShares(ride.id, this.#deps.now());
    await this.#audit(principal, 'ride.sharing_stopped', ride.id, requestId);
  }

  /** What a trusted contact sees: the car and where it is, but nothing about the rider. */
  public async shared(token: string): Promise<SharedRide> {
    const now = this.#deps.now();
    const ride = await this.#deps.rides.findSharedRide(hashToken(token), now);
    if (ride === null || !ACTIVE_RIDE_STATUSES.has(ride.status)) {
      throw new DomainError('NOT_FOUND', 'This link has expired');
    }
    const position = canShareSeeDriver(ride.status)
      ? await this.#deps.rides.findPosition(ride.id, 'driver')
      : null;
    return {
      ride,
      driver: ride.driverId === null ? null : await this.#deps.profiles.find(ride.driverId),
      driverPosition: position !== null && isFresh(position.recordedAt, now) ? position : null,
    };
  }

  async #participant(
    principal: Principal,
    rideId: string,
  ): Promise<{ ride: StoredRide; role: RideRole }> {
    const ride = await this.#deps.rides.findById(rideId);
    const role = ride === null ? null : roleInRide(ride, principal.userId);
    // Someone else's ride looks exactly like a missing one (OWASP API1:2023).
    if (ride === null || role === null) throw notFound();
    return { ride, role };
  }

  async #activeDriver(principal: Principal): Promise<DriverProfile | null> {
    const profile = await this.#deps.profiles.find(principal.userId);
    return profile?.status === 'active' ? profile : null;
  }

  async #replay(riderId: string, key: string, requestHash: string): Promise<StoredRide | null> {
    const earlier = await this.#deps.rides.findByIdempotencyKey(riderId, key);
    if (earlier === null) return null;
    if (earlier.requestHash !== requestHash) {
      throw new DomainError(
        'CONFLICT',
        'This Idempotency-Key was already used for another request',
      );
    }
    return earlier;
  }

  #audit(
    principal: Principal,
    action: string,
    rideId: string,
    requestId: string,
    metadata?: Readonly<Record<string, string | number>>,
  ): Promise<void> {
    return this.#deps.audit.record({
      actor: principal,
      action,
      target: { type: 'ride', id: rideId },
      outcome: action.startsWith('ride.pin_') ? 'failure' : 'success',
      requestId,
      ...(metadata === undefined ? {} : { metadata }),
    });
  }
}

function notFound(): DomainError {
  return new DomainError('NOT_FOUND', 'You have no ride with that id');
}

/** Four random digits from the operating system's secure generator. */
function newPin(): string {
  return randomInt(0, 10_000).toString().padStart(4, '0');
}

/** Constant-time comparison, so response timing reveals nothing about the PIN. */
function pinMatches(expected: string | null, given: string): boolean {
  if (expected === null) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A stable fingerprint of a booking, built field by field so key order cannot change it. */
function hashRequest(request: RideRequest): string {
  const { pickup, dropoff, tier, options } = request;
  return createHash('sha256')
    .update(
      JSON.stringify([
        pickup.lat,
        pickup.lng,
        dropoff.lat,
        dropoff.lng,
        tier,
        options.passengers,
        options.pets?.count ?? null,
        options.pets?.inCarrier ?? null,
        options.splitBetween ?? null,
      ]),
    )
    .digest('hex');
}
