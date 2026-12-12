import {
  assessDriverApplication,
  assessStanding,
  DomainError,
  grenadaDate,
  type CompliancePolicy,
  type DriverApplication,
  type TierPolicy,
} from '@windscreen/domain';
import type { Principal } from '../../http/plugins/auth.ts';
import type { AuditLog } from '../audit/audit.service.ts';
import type {
  ApplicationStatus,
  Decision,
  DriverApplicationRepository,
  StoredApplication,
} from './drivers.repository.ts';
import type { DriverDocumentRepository } from './documents.repository.ts';

export interface DriverServiceDeps {
  readonly repository: DriverApplicationRepository;
  readonly audit: AuditLog;
  readonly documents: DriverDocumentRepository;
  readonly tierPolicy: TierPolicy;
  readonly compliancePolicy: CompliancePolicy;
  readonly now: () => Date;
}

/** Driver sign-up: checks an application automatically, then a staff member decides. */
export class DriverService {
  readonly #deps: DriverServiceDeps;

  public constructor(deps: DriverServiceDeps) {
    this.#deps = deps;
  }

  public async apply(
    principal: Principal,
    application: DriverApplication,
    requestId: string,
  ): Promise<StoredApplication> {
    const today = grenadaDate(this.#deps.now());
    const assessment = assessDriverApplication(application, today, this.#deps.tierPolicy);

    // An application that fails an automatic check is not stored: the applicant fixes it and
    // sends it again, so staff only review applications that could be approved.
    if (!assessment.eligible) {
      await this.#deps.audit.record({
        actor: principal,
        action: 'driver_application.refused',
        target: { type: 'driver_application', id: null },
        outcome: 'failure',
        requestId,
        metadata: { problems: assessment.problems.map((p) => p.code).join(',') },
      });
      throw new DomainError('NOT_ELIGIBLE', 'The application does not meet the sign-up rules', {
        violations: assessment.problems.map((p) => ({ path: p.code, message: p.message })),
      });
    }

    const stored = await this.#deps.repository.createPending(
      principal.userId,
      application,
      assessment,
    );

    if (stored === null) {
      throw new DomainError('CONFLICT', 'You already have an application waiting for review');
    }
    await this.#deps.audit.record({
      actor: principal,
      action: 'driver_application.submitted',
      target: { type: 'driver_application', id: stored.id },
      outcome: 'success',
      requestId,
      metadata: { tier: assessment.tier },
    });
    return stored;
  }

  /** The caller's own application. The owner comes from the token, never from the request. */
  public async mine(principal: Principal): Promise<StoredApplication> {
    const stored = await this.#deps.repository.findLatestForUser(principal.userId);
    if (stored === null) throw new DomainError('NOT_FOUND', 'You have not applied to drive yet');
    return stored;
  }

  public list(status: ApplicationStatus, limit: number): Promise<StoredApplication[]> {
    return this.#deps.repository.listByStatus(status, limit);
  }

  public async decide(
    reviewer: Principal,
    applicationId: string,
    decision: Omit<Decision, 'decidedBy'>,
    requestId: string,
  ): Promise<StoredApplication> {
    await this.#refuseOwnApplication(reviewer, applicationId, decision.status, requestId);
    const stored =
      decision.status === 'approved'
        ? await this.#approve(reviewer, applicationId, decision.reason, requestId)
        : await this.#deps.repository.decide(applicationId, {
            ...decision,
            decidedBy: reviewer.userId,
          });
    await this.#deps.audit.record({
      actor: reviewer,
      action: `driver_application.${decision.status}`,
      target: { type: 'driver_application', id: applicationId },
      outcome: stored === null ? 'failure' : 'success',
      requestId,
    });
    if (stored === null) {
      throw new DomainError('NOT_FOUND', 'No application waiting for review has that id');
    }
    return stored;
  }

  /**
   * Approval needs every required document checked and accepted by staff, in date, before the
   * driver can take a ride. Approving also counts as the first in-person check.
   */
  async #approve(
    reviewer: Principal,
    applicationId: string,
    reason: string,
    requestId: string,
  ): Promise<StoredApplication | null> {
    const pending = await this.#deps.repository.findById(applicationId);
    if (pending?.status !== 'pending') return null;

    const today = grenadaDate(this.#deps.now());
    const standing = assessStanding(
      {
        ownership: pending.application.ownership,
        documents: await this.#deps.documents.listForUser(pending.userId),
        verifiedOn: today,
      },
      today,
      this.#deps.compliancePolicy,
    );
    if (!standing.canDrive) {
      await this.#deps.audit.record({
        actor: reviewer,
        action: 'driver_application.approval_blocked',
        target: { type: 'driver_application', id: applicationId },
        outcome: 'failure',
        requestId,
        metadata: { issues: standing.issues.map((i) => `${i.code}:${i.kind ?? '-'}`).join(',') },
      });
      throw new DomainError('NOT_ELIGIBLE', 'Some documents still need checking', {
        violations: standing.issues.map((i) => ({ path: i.kind ?? i.code, message: i.message })),
      });
    }
    return this.#deps.repository.approve(
      applicationId,
      { decidedBy: reviewer.userId, reason },
      today,
    );
  }

  /**
   * Separation of duties: staff may not decide their own application, so one person can never
   * approve themselves to drive. The applicant cannot change, so checking first is safe.
   */
  async #refuseOwnApplication(
    reviewer: Principal,
    applicationId: string,
    status: string,
    requestId: string,
  ): Promise<void> {
    const application = await this.#deps.repository.findById(applicationId);
    if (application?.userId !== reviewer.userId) return;
    await this.#deps.audit.record({
      actor: reviewer,
      action: `driver_application.${status}`,
      target: { type: 'driver_application', id: applicationId },
      outcome: 'failure',
      requestId,
      metadata: { reason: 'own_application' },
    });
    throw new DomainError('FORBIDDEN', 'Another staff member must decide your own application');
  }
}
