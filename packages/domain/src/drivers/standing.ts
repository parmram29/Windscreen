import {
  DOCUMENT_LABELS,
  EXPIRING_DOCUMENTS,
  requiredDocuments,
  type DocumentKind,
  type DocumentRecord,
} from './documents.ts';

/**
 * Whether an approved driver may take rides today. Checked when staff approve an application
 * and again by the daily compliance job, which suspends drivers whose standing lapses.
 */
export interface CompliancePolicy {
  /** Staff re-check every driver in person at least this often. */
  readonly reverifyEveryDays: number;
  /** Warn the driver this many days before a document expires. */
  readonly warnDaysBeforeExpiry: number;
}

/** Proposed values awaiting a decision (see README open items). */
export const PROPOSED_COMPLIANCE_POLICY: CompliancePolicy = Object.freeze({
  reverifyEveryDays: 365,
  warnDaysBeforeExpiry: 30,
});

export type StandingIssueCode =
  | 'DOCUMENT_MISSING'
  | 'DOCUMENT_EXPIRED'
  | 'EXPIRY_MISSING'
  | 'REVERIFICATION_DUE'
  /** Set by a staff member, never by the checks below; only staff can lift it. */
  | 'SUSPENDED_BY_STAFF';

export interface StandingIssue {
  readonly code: StandingIssueCode;
  readonly kind: DocumentKind | null;
  readonly message: string;
}

export interface Standing {
  readonly canDrive: boolean;
  readonly issues: readonly StandingIssue[];
  /** Accepted documents that lapse within the warning window. */
  readonly expiringSoon: readonly { readonly kind: DocumentKind; readonly expiresOn: string }[];
}

export interface StandingInput {
  readonly ownership: 'owned' | 'rented';
  /** Every document on file; only accepted ones count. */
  readonly documents: readonly DocumentRecord[];
  /** Date of the last in-person check, YYYY-MM-DD, or null before approval. */
  readonly verifiedOn: string | null;
}

/** Adds whole days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function assessStanding(
  input: StandingInput,
  today: string,
  policy: CompliancePolicy = PROPOSED_COMPLIANCE_POLICY,
): Standing {
  const issues: StandingIssue[] = [];
  const expiringSoon: { kind: DocumentKind; expiresOn: string }[] = [];
  const warnBy = addDays(today, policy.warnDaysBeforeExpiry);

  for (const kind of requiredDocuments(input.ownership)) {
    const label = DOCUMENT_LABELS[kind];
    const accepted = input.documents.filter(
      (doc) => doc.kind === kind && doc.status === 'accepted',
    );
    if (accepted.length === 0) {
      issues.push({ code: 'DOCUMENT_MISSING', kind, message: `${label} has not been accepted` });
      continue;
    }
    if (!EXPIRING_DOCUMENTS.has(kind)) continue;

    // The latest expiry among accepted copies counts, so a renewed document replaces an old one.
    const expiries = accepted.map((doc) => doc.expiresOn).filter((d): d is string => d !== null);
    const latest = expiries.sort().at(-1);
    if (latest === undefined) {
      issues.push({ code: 'EXPIRY_MISSING', kind, message: `${label} has no expiry date on file` });
    } else if (latest < today) {
      issues.push({ code: 'DOCUMENT_EXPIRED', kind, message: `${label} expired on ${latest}` });
    } else if (latest <= warnBy) {
      expiringSoon.push({ kind, expiresOn: latest });
    }
  }

  if (input.verifiedOn !== null && addDays(input.verifiedOn, policy.reverifyEveryDays) < today) {
    issues.push({
      code: 'REVERIFICATION_DUE',
      kind: null,
      message: 'The yearly in-person check is overdue',
    });
  }

  return { canDrive: issues.length === 0, issues, expiringSoon };
}
