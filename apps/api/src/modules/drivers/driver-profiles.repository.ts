import type { StandingIssue, TaxiTier, Vehicle } from '@windscreen/domain';
import { eq } from 'drizzle-orm';
import type { Database } from '../../infra/db/database.ts';
import { drivers } from '../../infra/db/schema.ts';

/** An approved driver: the vehicle they were approved with and whether they may drive today. */
export interface DriverProfile {
  readonly userId: string;
  readonly applicationId: string;
  readonly tier: TaxiTier;
  readonly ownership: 'owned' | 'rented';
  readonly plateNumber: string;
  readonly vehicle: Vehicle;
  readonly status: 'active' | 'suspended';
  readonly suspendedBy: 'compliance' | 'staff' | null;
  readonly suspensionReasons: readonly StandingIssue[];
  readonly verifiedOn: string;
}

export interface DriverProfileRepository {
  find(userId: string): Promise<DriverProfile | null>;
  /** Every approved driver, for the daily compliance check. */
  listAll(): Promise<DriverProfile[]>;
  setStanding(
    userId: string,
    standing:
      | { readonly status: 'active' }
      | {
          readonly status: 'suspended';
          readonly by: 'compliance' | 'staff';
          readonly reasons: readonly StandingIssue[];
        },
  ): Promise<void>;
  setVerifiedOn(userId: string, date: string): Promise<DriverProfile | null>;
}

type Row = typeof drivers.$inferSelect;

export class DrizzleDriverProfileRepository implements DriverProfileRepository {
  readonly #db: Database;

  public constructor(db: Database) {
    this.#db = db;
  }

  public async find(userId: string): Promise<DriverProfile | null> {
    const [row] = await this.#db.select().from(drivers).where(eq(drivers.userId, userId));
    return row === undefined ? null : toProfile(row);
  }

  public async listAll(): Promise<DriverProfile[]> {
    const rows = await this.#db.select().from(drivers).orderBy(drivers.userId);
    return rows.map(toProfile);
  }

  public async setStanding(
    userId: string,
    standing: Parameters<DriverProfileRepository['setStanding']>[1],
  ): Promise<void> {
    await this.#db
      .update(drivers)
      .set(
        standing.status === 'active'
          ? { status: 'active', suspendedBy: null, suspensionReasons: [], updatedAt: new Date() }
          : {
              status: 'suspended',
              suspendedBy: standing.by,
              suspensionReasons: [...standing.reasons],
              updatedAt: new Date(),
            },
      )
      .where(eq(drivers.userId, userId));
  }

  public async setVerifiedOn(userId: string, date: string): Promise<DriverProfile | null> {
    const [row] = await this.#db
      .update(drivers)
      .set({ verifiedOn: date, updatedAt: new Date() })
      .where(eq(drivers.userId, userId))
      .returning();
    return row === undefined ? null : toProfile(row);
  }
}

export function toProfile(row: Row): DriverProfile {
  return {
    userId: row.userId,
    applicationId: row.applicationId,
    tier: row.tier,
    ownership: row.ownership,
    plateNumber: row.plateNumber,
    vehicle: row.vehicle,
    status: row.status,
    suspendedBy: row.suspendedBy,
    suspensionReasons: row.suspensionReasons,
    verifiedOn: row.verifiedOn,
  };
}
