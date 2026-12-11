import {
  assessStanding,
  DomainError,
  grenadaDate,
  type CompliancePolicy,
  type Standing,
} from '@windscreen/domain';
import type { Principal } from '../../http/plugins/auth.ts';
import type { AuditLog } from '../audit/audit.service.ts';
import type { DriverProfile, DriverProfileRepository } from './driver-profiles.repository.ts';
import type { DriverDocumentRepository } from './documents.repository.ts';

export interface ComplianceServiceDeps {
  readonly profiles: DriverProfileRepository;
  readonly documents: DriverDocumentRepository;
  readonly audit: AuditLog;
  readonly policy: CompliancePolicy;
  readonly now: () => Date;
}

export interface SweepReport {
  readonly checked: number;
  readonly suspended: readonly string[];
  readonly reinstated: readonly string[];
  /** Drivers with a document running out soon, to be reminded. */
  readonly expiringSoon: readonly string[];
}

/**
 * Keeps approved drivers in good standing. Runs daily (src/jobs/driver-compliance.ts) and after
 * each document review: a lapsed licence, registration or insurance, or an overdue yearly check,
 * suspends the driver at once; fixing it reinstates them. Staff suspensions are never lifted here.
 */
export class ComplianceService {
  readonly #deps: ComplianceServiceDeps;

  public constructor(deps: ComplianceServiceDeps) {
    this.#deps = deps;
  }

  public async sweep(requestId: string): Promise<SweepReport> {
    const suspended: string[] = [];
    const reinstated: string[] = [];
    const expiringSoon: string[] = [];
    const profiles = await this.#deps.profiles.listAll();
    for (const profile of profiles) {
      const { change, standing } = await this.#apply(profile, requestId);
      if (change === 'suspended') suspended.push(profile.userId);
      if (change === 'reinstated') reinstated.push(profile.userId);
      if (standing.expiringSoon.length > 0) expiringSoon.push(profile.userId);
    }
    return { checked: profiles.length, suspended, reinstated, expiringSoon };
  }

  /** Re-checks one driver, if they have been approved. */
  public async reassess(userId: string, requestId: string): Promise<void> {
    const profile = await this.#deps.profiles.find(userId);
    if (profile !== null) await this.#apply(profile, requestId);
  }

  /** Records the yearly in-person check and re-checks the driver. */
  public async recordReverification(
    reviewer: Principal,
    userId: string,
    requestId: string,
  ): Promise<DriverProfile> {
    await this.#refuseOwnRecord(reviewer, userId, 'driver.reverified', requestId);
    const today = grenadaDate(this.#deps.now());
    const updated = await this.#deps.profiles.setVerifiedOn(userId, today);
    if (updated === null) throw new DomainError('NOT_FOUND', 'No approved driver has that id');
    await this.#deps.audit.record({
      actor: reviewer,
      action: 'driver.reverified',
      target: { type: 'driver', id: userId },
      outcome: 'success',
      requestId,
    });
    await this.#apply(updated, requestId);
    return (await this.#deps.profiles.find(userId)) ?? updated;
  }

  /**
   * Takes a driver off the road at once, for a reason the checks cannot see, such as a
   * complaint under investigation. Only staff can lift it; the daily check never does.
   */
  public async suspend(
    reviewer: Principal,
    userId: string,
    reason: string,
    requestId: string,
  ): Promise<DriverProfile> {
    await this.#refuseOwnRecord(reviewer, userId, 'driver.suspended', requestId);
    const profile = await this.#deps.profiles.find(userId);
    if (profile === null) throw new DomainError('NOT_FOUND', 'No approved driver has that id');
    await this.#deps.profiles.setStanding(userId, {
      status: 'suspended',
      by: 'staff',
      reasons: [{ code: 'SUSPENDED_BY_STAFF', kind: null, message: reason }],
    });
    await this.#deps.audit.record({
      actor: reviewer,
      action: 'driver.suspended',
      target: { type: 'driver', id: userId },
      outcome: 'success',
      requestId,
      metadata: { by: 'staff' },
    });
    return (await this.#deps.profiles.find(userId)) ?? profile;
  }

  /**
   * Lifts a staff suspension. The driver goes back on the road only if their documents and
   * yearly check are in order; otherwise they stay suspended for those reasons instead, which
   * the daily check lifts once they are fixed.
   */
  public async reinstate(
    reviewer: Principal,
    userId: string,
    requestId: string,
  ): Promise<DriverProfile> {
    await this.#refuseOwnRecord(reviewer, userId, 'driver.reinstated', requestId);
    const profile = await this.#deps.profiles.find(userId);
    if (profile?.suspendedBy !== 'staff') {
      throw new DomainError('NOT_FOUND', 'No driver suspended by staff has that id');
    }
    const standing = await this.#standing(profile);
    await this.#deps.profiles.setStanding(
      userId,
      standing.canDrive
        ? { status: 'active' }
        : { status: 'suspended', by: 'compliance', reasons: standing.issues },
    );
    await this.#deps.audit.record({
      actor: reviewer,
      action: 'driver.reinstated',
      target: { type: 'driver', id: userId },
      outcome: standing.canDrive ? 'success' : 'failure',
      requestId,
      metadata: { issues: standing.issues.map((i) => i.code).join(',') },
    });
    return (await this.#deps.profiles.find(userId)) ?? profile;
  }

  /** Separation of duties: staff never act on their own driver record. */
  async #refuseOwnRecord(
    reviewer: Principal,
    userId: string,
    action: string,
    requestId: string,
  ): Promise<void> {
    if (reviewer.userId !== userId) return;
    await this.#deps.audit.record({
      actor: reviewer,
      action,
      target: { type: 'driver', id: userId },
      outcome: 'failure',
      requestId,
      metadata: { reason: 'own_record' },
    });
    throw new DomainError('FORBIDDEN', 'Another staff member must do this for your own account');
  }

  async #standing(profile: DriverProfile): Promise<Standing> {
    return assessStanding(
      {
        ownership: profile.ownership,
        documents: await this.#deps.documents.listForUser(profile.userId),
        verifiedOn: profile.verifiedOn,
      },
      grenadaDate(this.#deps.now()),
      this.#deps.policy,
    );
  }

  async #apply(
    profile: DriverProfile,
    requestId: string,
  ): Promise<{ change: 'suspended' | 'reinstated' | null; standing: Standing }> {
    const standing = await this.#standing(profile);

    let change: 'suspended' | 'reinstated' | null = null;
    if (profile.status === 'active' && !standing.canDrive) {
      await this.#deps.profiles.setStanding(profile.userId, {
        status: 'suspended',
        by: 'compliance',
        reasons: standing.issues,
      });
      change = 'suspended';
    } else if (profile.suspendedBy === 'compliance' && standing.canDrive) {
      await this.#deps.profiles.setStanding(profile.userId, { status: 'active' });
      change = 'reinstated';
    }

    if (change !== null) {
      await this.#deps.audit.record({
        actor: null,
        action: `driver.${change}`,
        target: { type: 'driver', id: profile.userId },
        outcome: 'success',
        requestId,
        metadata: { issues: standing.issues.map((i) => i.code).join(',') },
      });
    }
    return { change, standing };
  }
}
