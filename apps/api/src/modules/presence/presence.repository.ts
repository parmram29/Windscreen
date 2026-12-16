import type { LatLng, TaxiTier } from '@windscreen/domain';
import { and, eq, gt, inArray, notExists, sql } from 'drizzle-orm';
import type { Database } from '../../infra/db/database.ts';
import { driverPresence, drivers, rides } from '../../infra/db/schema.ts';

export interface PresentRow {
  readonly userId: string;
  readonly position: LatLng;
  readonly tier: TaxiTier;
}

export interface PresenceRepository {
  upsert(userId: string, position: LatLng, at: Date): Promise<void>;
  remove(userId: string): Promise<void>;
  find(userId: string, since: Date): Promise<LatLng | null>;
  /** Drivers seen since `since`, in good standing and not already on a ride. */
  listAvailable(since: Date): Promise<PresentRow[]>;
}

export class DrizzlePresenceRepository implements PresenceRepository {
  readonly #db: Database;

  public constructor(db: Database) {
    this.#db = db;
  }

  public async upsert(userId: string, position: LatLng, at: Date): Promise<void> {
    await this.#db
      .insert(driverPresence)
      .values({ userId, lat: position.lat, lng: position.lng, updatedAt: at })
      .onConflictDoUpdate({
        target: driverPresence.userId,
        set: { lat: position.lat, lng: position.lng, updatedAt: at },
      });
  }

  public async remove(userId: string): Promise<void> {
    await this.#db.delete(driverPresence).where(eq(driverPresence.userId, userId));
  }

  public async find(userId: string, since: Date): Promise<LatLng | null> {
    const [row] = await this.#db
      .select()
      .from(driverPresence)
      .where(and(eq(driverPresence.userId, userId), gt(driverPresence.updatedAt, since)));
    return row === undefined ? null : { lat: row.lat, lng: row.lng };
  }

  public async listAvailable(since: Date): Promise<PresentRow[]> {
    const busy = this.#db
      .select({ one: sql`1` })
      .from(rides)
      .where(
        and(
          eq(rides.driverId, driverPresence.userId),
          inArray(rides.status, ['accepted', 'arrived', 'in_progress']),
        ),
      );
    const rows = await this.#db
      .select({
        userId: driverPresence.userId,
        lat: driverPresence.lat,
        lng: driverPresence.lng,
        tier: drivers.tier,
      })
      .from(driverPresence)
      .innerJoin(drivers, eq(drivers.userId, driverPresence.userId))
      .where(
        and(gt(driverPresence.updatedAt, since), eq(drivers.status, 'active'), notExists(busy)),
      );
    return rows.map((r) => ({
      userId: r.userId,
      position: { lat: r.lat, lng: r.lng },
      tier: r.tier,
    }));
  }
}
