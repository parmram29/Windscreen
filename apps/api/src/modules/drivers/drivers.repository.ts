import type { DriverApplication, Eligibility } from '@windscreen/domain';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Database } from '../../infra/db/database.ts';
import { postgresCode, UNIQUE_VIOLATION } from '../../infra/db/errors.ts';
import { driverApplications, drivers } from '../../infra/db/schema.ts';

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface StoredApplication {
  readonly id: string;
  readonly userId: string;
  readonly status: ApplicationStatus;
  readonly application: DriverApplication;
  readonly assessment: Eligibility;
  readonly decisionReason: string | null;
  readonly createdAt: Date;
  readonly decidedAt: Date | null;
}

export interface Decision {
  readonly status: Exclude<ApplicationStatus, 'pending'>;
  readonly decidedBy: string;
  readonly reason: string;
}

/** Persistence port for driver applications. Services depend on this, not on the database. */
export interface DriverApplicationRepository {
  /** @returns null when the user already has an application waiting for review. */
  createPending(
    userId: string,
    application: DriverApplication,
    assessment: Eligibility,
  ): Promise<StoredApplication | null>;
  findLatestForUser(userId: string): Promise<StoredApplication | null>;
  findById(id: string): Promise<StoredApplication | null>;
  listByStatus(status: ApplicationStatus, limit: number): Promise<StoredApplication[]>;
  /** Applies a decision only if the application is still pending. @returns null otherwise. */
  decide(id: string, decision: Decision): Promise<StoredApplication | null>;
  /**
   * Approves a pending application and records the applicant as a driver, in one transaction,
   * so there is never an approved application without a driver record or the other way round.
   * @returns null when the application is no longer pending.
   */
  approve(
    id: string,
    decision: Omit<Decision, 'status'>,
    verifiedOn: string,
  ): Promise<StoredApplication | null>;
}

type Row = typeof driverApplications.$inferSelect;

export class DrizzleDriverApplicationRepository implements DriverApplicationRepository {
  readonly #db: Database;

  public constructor(db: Database) {
    this.#db = db;
  }

  public async createPending(
    userId: string,
    application: DriverApplication,
    assessment: Eligibility,
  ): Promise<StoredApplication | null> {
    try {
      const [row] = await this.#db
        .insert(driverApplications)
        .values({
          userId,
          plateNumber: application.plateNumber,
          vehicle: application.vehicle,
          registration: application.registration,
          insurance: application.insurance,
          ownership: application.ownership,
          ownerPermissionProvided: application.ownerPermissionProvided,
          assessedTier: assessment.tier,
          problems: [...assessment.problems],
        })
        .returning();
      return row === undefined ? null : toStored(row);
    } catch (error) {
      // The partial unique index allows one pending application per user; the database, not a
      // read-then-write check, enforces it, so two quick submissions cannot both get through.
      if (postgresCode(error) === UNIQUE_VIOLATION) return null;
      throw error;
    }
  }

  public async findLatestForUser(userId: string): Promise<StoredApplication | null> {
    const [row] = await this.#db
      .select()
      .from(driverApplications)
      .where(eq(driverApplications.userId, userId))
      .orderBy(desc(driverApplications.createdAt))
      .limit(1);
    return row === undefined ? null : toStored(row);
  }

  public async findById(id: string): Promise<StoredApplication | null> {
    const [row] = await this.#db
      .select()
      .from(driverApplications)
      .where(eq(driverApplications.id, id));
    return row === undefined ? null : toStored(row);
  }

  public async listByStatus(
    status: ApplicationStatus,
    limit: number,
  ): Promise<StoredApplication[]> {
    const rows = await this.#db
      .select()
      .from(driverApplications)
      .where(eq(driverApplications.status, status))
      .orderBy(asc(driverApplications.createdAt))
      .limit(limit);
    return rows.map(toStored);
  }

  public async decide(id: string, decision: Decision): Promise<StoredApplication | null> {
    const now = new Date();
    const [row] = await this.#db
      .update(driverApplications)
      .set({
        status: decision.status,
        decidedBy: decision.decidedBy,
        decisionReason: decision.reason,
        decidedAt: now,
        updatedAt: now,
      })
      .where(and(eq(driverApplications.id, id), eq(driverApplications.status, 'pending')))
      .returning();
    return row === undefined ? null : toStored(row);
  }

  public approve(
    id: string,
    decision: Omit<Decision, 'status'>,
    verifiedOn: string,
  ): Promise<StoredApplication | null> {
    return this.#db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx
        .update(driverApplications)
        .set({
          status: 'approved',
          decidedBy: decision.decidedBy,
          decisionReason: decision.reason,
          decidedAt: now,
          updatedAt: now,
        })
        .where(and(eq(driverApplications.id, id), eq(driverApplications.status, 'pending')))
        .returning();
      if (row === undefined || row.assessedTier === null) return null;

      // A driver approved again (a new car, say) keeps one record, updated to the new vehicle.
      const profile = {
        applicationId: row.id,
        tier: row.assessedTier,
        ownership: row.ownership,
        plateNumber: row.plateNumber,
        vehicle: row.vehicle,
        status: 'active' as const,
        suspendedBy: null,
        suspensionReasons: [],
        verifiedOn,
        updatedAt: now,
      };
      await tx
        .insert(drivers)
        .values({ userId: row.userId, ...profile })
        .onConflictDoUpdate({ target: drivers.userId, set: profile });
      return toStored(row);
    });
  }
}

function toStored(row: Row): StoredApplication {
  const problems = row.problems;
  return {
    id: row.id,
    userId: row.userId,
    status: row.status,
    application: {
      plateNumber: row.plateNumber,
      vehicle: row.vehicle,
      registration: row.registration,
      insurance: row.insurance,
      ownership: row.ownership,
      ownerPermissionProvided: row.ownerPermissionProvided,
    },
    assessment: { eligible: problems.length === 0, tier: row.assessedTier, problems },
    decisionReason: row.decisionReason,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt,
  };
}
