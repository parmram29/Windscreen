import { canSendLocation, type RideRole, type RideStatus, type TaxiTier } from '@windscreen/domain';
import { and, asc, count, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../../infra/db/database.ts';
import { postgresCode, UNIQUE_VIOLATION } from '../../infra/db/errors.ts';
import {
  ridePositions,
  rides,
  rideShares,
  type StoredQuote,
  type StoredRideOptions,
} from '../../infra/db/schema.ts';

export type StoredRide = typeof rides.$inferSelect;
export type NewRide = Pick<
  typeof rides.$inferInsert,
  | 'riderId'
  | 'tier'
  | 'pickupLat'
  | 'pickupLng'
  | 'dropoffLat'
  | 'dropoffLng'
  | 'pin'
  | 'idempotencyKey'
  | 'requestHash'
  | 'requestedAt'
> & { readonly options: StoredRideOptions; readonly quote: StoredQuote };

/** What a state change writes. `version` is checked and bumped by the repository. */
export interface RidePatch {
  readonly status: RideStatus;
  readonly driverId?: string | null;
  readonly pin?: string | null;
  readonly pinAttempts?: number;
  readonly acceptedAt?: Date;
  readonly arrivedAt?: Date;
  readonly startedAt?: Date;
  readonly completedAt?: Date;
  readonly cancelledAt?: Date;
  readonly cancelledBy?: RideRole;
  readonly cancelReason?: string | null;
}

export interface Position {
  readonly lat: number;
  readonly lng: number;
  readonly accuracyMeters: number | null;
  readonly recordedAt: Date;
}

export type CreateRideResult =
  { readonly kind: 'created'; readonly ride: StoredRide } | { readonly kind: 'unique_violation' };

export type TransitionResult =
  | { readonly kind: 'updated'; readonly ride: StoredRide }
  | { readonly kind: 'stale' }
  | { readonly kind: 'unique_violation' };

export interface RideRepository {
  create(ride: NewRide): Promise<CreateRideResult>;
  findById(id: string): Promise<StoredRide | null>;
  findByIdempotencyKey(riderId: string, key: string): Promise<StoredRide | null>;
  /** Requests for this tier made since `since`, oldest first. */
  listOpenRequests(tier: TaxiTier, since: Date, limit: number): Promise<StoredRide[]>;
  /** The ride this person is in that is still under way, as rider or as driver. */
  findActiveFor(userId: string): Promise<StoredRide | null>;
  /**
   * Applies `patch` only if the ride is still at `version` (optimistic locking), so two requests
   * racing on one ride cannot both win. When the ride ends, its live positions are deleted and
   * its share links revoked in the same transaction.
   */
  transition(id: string, version: number, patch: RidePatch): Promise<TransitionResult>;
  /**
   * Counts one PIN try before the PIN is compared, in a single statement, so parallel guesses
   * cannot slip past the limit. @returns the ride as it is after counting, or null when the
   * caller is not the ride's driver at pick-up or no tries are left.
   */
  reservePinAttempt(id: string, driverId: string, maxAttempts: number): Promise<StoredRide | null>;
  /**
   * Stores the latest position only if `role` may still share it for the ride's current status,
   * checked under a lock on the ride, so a position cannot land after the ride has ended and its
   * positions were deleted. @returns false when sharing is off.
   */
  savePosition(rideId: string, role: RideRole, position: Position): Promise<boolean>;
  findPosition(rideId: string, role: RideRole): Promise<Position | null>;
  createShare(rideId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  countLiveShares(rideId: string, now: Date): Promise<number>;
  revokeShares(rideId: string, now: Date): Promise<void>;
  /** The ride behind a live share link, or null when the link is unknown, revoked or expired. */
  findSharedRide(tokenHash: string, now: Date): Promise<StoredRide | null>;
}

const ENDED: ReadonlySet<RideStatus> = new Set(['completed', 'cancelled']);

export class DrizzleRideRepository implements RideRepository {
  readonly #db: Database;

  public constructor(db: Database) {
    this.#db = db;
  }

  public async create(ride: NewRide): Promise<CreateRideResult> {
    try {
      const [row] = await this.#db.insert(rides).values(ride).returning();
      if (row === undefined) throw new Error('insert returned no row');
      return { kind: 'created', ride: row };
    } catch (error) {
      // Either the same idempotency key, or a second ride while one is under way. The service
      // tells them apart by looking the key up again.
      if (postgresCode(error) === UNIQUE_VIOLATION) return { kind: 'unique_violation' };
      throw error;
    }
  }

  public async findById(id: string): Promise<StoredRide | null> {
    const [row] = await this.#db.select().from(rides).where(eq(rides.id, id));
    return row ?? null;
  }

  public async findByIdempotencyKey(riderId: string, key: string): Promise<StoredRide | null> {
    const [row] = await this.#db
      .select()
      .from(rides)
      .where(and(eq(rides.riderId, riderId), eq(rides.idempotencyKey, key)));
    return row ?? null;
  }

  public async findActiveFor(userId: string): Promise<StoredRide | null> {
    const [row] = await this.#db
      .select()
      .from(rides)
      .where(
        and(
          or(eq(rides.riderId, userId), eq(rides.driverId, userId)),
          inArray(rides.status, ['requested', 'accepted', 'arrived', 'in_progress']),
        ),
      )
      .orderBy(desc(rides.requestedAt))
      .limit(1);
    return row ?? null;
  }

  public listOpenRequests(tier: TaxiTier, since: Date, limit: number): Promise<StoredRide[]> {
    return this.#db
      .select()
      .from(rides)
      .where(and(eq(rides.status, 'requested'), eq(rides.tier, tier), gt(rides.requestedAt, since)))
      .orderBy(asc(rides.requestedAt))
      .limit(limit);
  }

  public async transition(
    id: string,
    version: number,
    patch: RidePatch,
  ): Promise<TransitionResult> {
    try {
      return await this.#db.transaction(async (tx) => {
        const now = new Date();
        const [row] = await tx
          .update(rides)
          .set({ ...patch, version: version + 1, updatedAt: now })
          .where(and(eq(rides.id, id), eq(rides.version, version)))
          .returning();
        if (row === undefined) return { kind: 'stale' } as const;
        if (ENDED.has(row.status)) {
          await tx.delete(ridePositions).where(eq(ridePositions.rideId, id));
          await tx
            .update(rideShares)
            .set({ revokedAt: now })
            .where(and(eq(rideShares.rideId, id), isNull(rideShares.revokedAt)));
        }
        return { kind: 'updated', ride: row } as const;
      });
    } catch (error) {
      // A driver accepting while already on another ride breaks the one-ride-per-driver index.
      if (postgresCode(error) === UNIQUE_VIOLATION) return { kind: 'unique_violation' };
      throw error;
    }
  }

  public async reservePinAttempt(
    id: string,
    driverId: string,
    maxAttempts: number,
  ): Promise<StoredRide | null> {
    const [row] = await this.#db
      .update(rides)
      .set({
        pinAttempts: sql`${rides.pinAttempts} + 1`,
        version: sql`${rides.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(rides.id, id),
          eq(rides.driverId, driverId),
          eq(rides.status, 'arrived'),
          lt(rides.pinAttempts, maxAttempts),
        ),
      )
      .returning();
    return row ?? null;
  }

  public savePosition(rideId: string, role: RideRole, position: Position): Promise<boolean> {
    return this.#db.transaction(async (tx) => {
      // FOR SHARE makes an ending transition wait for this write, and this write wait for an
      // ending transition, so the status checked here is still the status when the row lands.
      const [ride] = await tx
        .select({ status: rides.status })
        .from(rides)
        .where(eq(rides.id, rideId))
        .for('share');
      if (ride === undefined || !canSendLocation(role, ride.status)) return false;
      // One row per side, overwritten each time: the latest position only, never a trail.
      await tx
        .insert(ridePositions)
        .values({ rideId, role, ...position })
        .onConflictDoUpdate({
          target: [ridePositions.rideId, ridePositions.role],
          set: { ...position },
        });
      return true;
    });
  }

  public async findPosition(rideId: string, role: RideRole): Promise<Position | null> {
    const [row] = await this.#db
      .select()
      .from(ridePositions)
      .where(and(eq(ridePositions.rideId, rideId), eq(ridePositions.role, role)));
    return row === undefined
      ? null
      : {
          lat: row.lat,
          lng: row.lng,
          accuracyMeters: row.accuracyMeters,
          recordedAt: row.recordedAt,
        };
  }

  public async createShare(rideId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.#db.insert(rideShares).values({ rideId, tokenHash, expiresAt });
  }

  public async countLiveShares(rideId: string, now: Date): Promise<number> {
    const [row] = await this.#db
      .select({ value: count() })
      .from(rideShares)
      .where(
        and(
          eq(rideShares.rideId, rideId),
          isNull(rideShares.revokedAt),
          gt(rideShares.expiresAt, now),
        ),
      );
    return row?.value ?? 0;
  }

  public async revokeShares(rideId: string, now: Date): Promise<void> {
    await this.#db
      .update(rideShares)
      .set({ revokedAt: now })
      .where(and(eq(rideShares.rideId, rideId), isNull(rideShares.revokedAt)));
  }

  public async findSharedRide(tokenHash: string, now: Date): Promise<StoredRide | null> {
    const [row] = await this.#db
      .select({ ride: rides })
      .from(rideShares)
      .innerJoin(rides, eq(rides.id, rideShares.rideId))
      .where(
        and(
          eq(rideShares.tokenHash, tokenHash),
          isNull(rideShares.revokedAt),
          gt(rideShares.expiresAt, now),
        ),
      );
    return row?.ride ?? null;
  }
}
