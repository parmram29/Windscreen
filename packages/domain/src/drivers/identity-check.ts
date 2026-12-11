/**
 * Random identity checks: from time to time a driver is asked for a selfie that is compared with
 * their accepted driver photo, so the person driving is the person who was vetted. The face
 * comparison itself is a service chosen later; this file only decides when to ask.
 */
export interface IdentityCheckPolicy {
  /** Chance of asking when a driver goes online, between 0 and 1. */
  readonly chancePerSession: number;
  /** Never ask more often than this. */
  readonly minHoursBetweenChecks: number;
  /** Always ask if the last check is older than this. */
  readonly maxDaysWithoutCheck: number;
}

/** Proposed values awaiting a decision (see README open items). */
export const PROPOSED_IDENTITY_CHECK_POLICY: IdentityCheckPolicy = Object.freeze({
  chancePerSession: 0.1,
  minHoursBetweenChecks: 24,
  maxDaysWithoutCheck: 14,
});

const HOUR_MS = 3_600_000;

export function shouldAskForIdentityCheck(
  lastCheckAt: Date | null,
  now: Date,
  random: () => number,
  policy: IdentityCheckPolicy = PROPOSED_IDENTITY_CHECK_POLICY,
): boolean {
  if (lastCheckAt === null) return true;
  const hoursSince = (now.getTime() - lastCheckAt.getTime()) / HOUR_MS;
  if (hoursSince < policy.minHoursBetweenChecks) return false;
  if (hoursSince >= policy.maxDaysWithoutCheck * 24) return true;
  return random() < policy.chancePerSession;
}
