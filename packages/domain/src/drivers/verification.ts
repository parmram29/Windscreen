import type { TaxiTier } from '../taxi/tiers.ts';
import { err, ok, type Result } from '../shared/result.ts';
import {
  assessDriverApplication,
  normalisePlate,
  type DriverApplication,
  PROPOSED_TIER_POLICY,
  type EligibilityProblemCode,
  type TierPolicy,
  type Vehicle,
} from './eligibility.ts';

/*
 * Driver verification.
 *
 * Grenada has no public service that confirms a plate or an insurance policy (see
 * docs/adr/0010-driver-verification.md), so nothing here can prove a document is genuine. What it
 * does is everything that does not need a person: every document is checked for presence, file
 * quality, dates and agreement with the others; expiry is tracked and a driver is suspended the
 * day a document runs out. A person makes the one decision a machine cannot, and cannot approve
 * until the checks pass and they have ticked what they confirmed outside the app.
 */

export type DocumentKind =
  | 'registration'
  | 'inspection'
  | 'insurance'
  | 'driver_licence'
  | 'licence_decal'
  | 'vehicle_photo'
  | 'owner_permission';

/** The file a driver attached. Only its description is kept here; the bytes live in storage. */
export interface Evidence {
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

/** What a driver typed from a document, next to the photo of it. `null` means not given yet. */
export interface DocumentRecord {
  readonly kind: DocumentKind;
  readonly evidence: Evidence | null;
  /** Name as printed: the registered owner, the insured, the licence holder, or the owner giving permission. */
  readonly holderName: string | null;
  readonly plateNumber: string | null;
  readonly issuedOn: string | null;
  readonly expiresOn: string | null;
  readonly coversHire: boolean | null;
  /** Registration only. */
  readonly vehicle: { readonly make: string; readonly model: string; readonly year: number } | null;
}

export function blankDocument(kind: DocumentKind): DocumentRecord {
  return {
    kind,
    evidence: null,
    holderName: null,
    plateNumber: null,
    issuedOn: null,
    expiresOn: null,
    coversHire: null,
    vehicle: null,
  };
}

type Detail = 'holderName' | 'plateNumber' | 'issuedOn' | 'expiresOn' | 'coversHire' | 'vehicle';

export interface DocumentRule {
  readonly label: string;
  /** The details a driver copies from this document. */
  readonly details: readonly Detail[];
  /** Whether it runs out, which makes it count toward suspension. */
  readonly expires: boolean;
  /** Only rented vehicles need it. */
  readonly rentedOnly: boolean;
}

/**
 * Which documents are needed and what is read from each. This is a proposal: the Transport
 * Commission and the police may require more or different papers (README, open decisions).
 */
export const DOCUMENT_RULES: Readonly<Record<DocumentKind, DocumentRule>> = Object.freeze({
  registration: {
    label: 'Vehicle registration',
    details: ['holderName', 'plateNumber', 'vehicle'],
    expires: false,
    rentedOnly: false,
  },
  inspection: {
    label: 'Inspection certificate',
    details: ['plateNumber', 'issuedOn', 'expiresOn'],
    expires: true,
    rentedOnly: false,
  },
  insurance: {
    label: 'Insurance certificate',
    details: ['holderName', 'plateNumber', 'expiresOn', 'coversHire'],
    expires: true,
    rentedOnly: false,
  },
  licence_decal: {
    label: 'Licence decal on the windscreen',
    details: ['plateNumber', 'expiresOn'],
    expires: true,
    rentedOnly: false,
  },
  driver_licence: {
    label: 'Driver’s licence',
    details: ['holderName', 'expiresOn'],
    expires: true,
    rentedOnly: false,
  },
  vehicle_photo: {
    label: 'Photo of the vehicle',
    details: ['plateNumber'],
    expires: false,
    rentedOnly: false,
  },
  owner_permission: {
    label: 'Owner’s written permission',
    details: ['holderName'],
    expires: false,
    rentedOnly: true,
  },
});

export const DOCUMENT_ORDER: readonly DocumentKind[] = [
  'registration',
  'insurance',
  'inspection',
  'licence_decal',
  'driver_licence',
  'vehicle_photo',
  'owner_permission',
];

export interface VerificationPolicy {
  /** A document with fewer days left than this cannot be approved: it would lapse straight away. */
  readonly minDaysLeftToApprove: number;
  /** Days before expiry on which a driver is reminded. */
  readonly reminderDays: readonly number[];
  readonly allowedMimeTypes: readonly string[];
  readonly maxEvidenceBytes: number;
  /** A date further ahead than this is a typing mistake. */
  readonly maxYearsAhead: number;
}

export const PROPOSED_VERIFICATION_POLICY: VerificationPolicy = Object.freeze({
  minDaysLeftToApprove: 14,
  reminderDays: Object.freeze([30, 14, 7, 1]),
  allowedMimeTypes: Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  maxEvidenceBytes: 10 * 1024 * 1024,
  maxYearsAhead: 10,
});

// ---------------------------------------------------------------- dates

/** True for a real calendar date written YYYY-MM-DD. */
export function isIsoDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match === null) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const DAY_MS = 86_400_000;

/** Whole days from one YYYY-MM-DD date to another; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

// ------------------------------------------------------------- checks

export type FindingCode =
  | 'MISSING_DOCUMENT'
  | 'MISSING_DETAIL'
  | 'BAD_FILE_TYPE'
  | 'FILE_TOO_LARGE'
  | 'FILE_EMPTY'
  | 'BAD_DATE'
  | 'DOCUMENT_EXPIRED'
  | 'EXPIRES_TOO_SOON'
  | 'INSURANCE_NOT_FOR_HIRE'
  | 'PLATE_MISMATCH'
  | 'NAME_MISMATCH'
  | 'PLATE_IN_USE'
  | Extract<EligibilityProblemCode, 'VEHICLE_MISMATCH' | 'VEHICLE_TOO_OLD' | 'TOO_FEW_SEATS'>;

/** A blocker stops the application; a review finding is passed to the person who decides. */
export type Severity = 'blocker' | 'review';

export interface Finding {
  readonly code: FindingCode;
  readonly severity: Severity;
  /** The document it is about, when it is about one. */
  readonly kind: DocumentKind | null;
  /** Written for the driver, saying what to change. */
  readonly message: string;
}

export interface CaseInput {
  /** The driver's own name, as on their licence. */
  readonly driverName: string;
  /** The plate the driver says the vehicle carries. */
  readonly plateNumber: string;
  readonly vehicle: Vehicle;
  readonly ownership: 'owned' | 'rented';
  readonly documents: readonly DocumentRecord[];
}

/** What the checks need to know about everyone else. */
export interface CheckContext {
  /** Plates already approved for a different driver. */
  readonly platesInUse?: ReadonlySet<string>;
  readonly policy?: VerificationPolicy;
  readonly tierPolicy?: TierPolicy;
}

export interface CheckReport {
  readonly findings: readonly Finding[];
  /** Nothing is left that the driver must fix. */
  readonly ready: boolean;
  /** The tier the vehicle would join, set only when nothing blocks it. */
  readonly tier: TaxiTier | null;
}

export function requiredDocuments(ownership: 'owned' | 'rented'): DocumentKind[] {
  return DOCUMENT_ORDER.filter((k) => !DOCUMENT_RULES[k].rentedOnly || ownership === 'rented');
}

const text = (value: string | null): string => (value ?? '').trim();

/** Words of a name with accents, punctuation and initials removed, so "J. Smith" is not "John". */
function nameWords(name: string): Set<string> {
  return new Set(
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length > 1),
  );
}

/** Same when the words agree; "John Smith" and "John Michael Smith" agree because one holds the other. */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [nameWords(a), nameWords(b)];
  if (x.size === 0 || y.size === 0) return false;
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  return [...small].every((w) => large.has(w));
}

/**
 * Runs every check that needs no person. Safe to call on every keystroke: it is pure and fast.
 * The same function runs when the driver submits and again when a reviewer decides, so a document
 * that lapsed while the application waited cannot be approved.
 */
export function runAutomatedChecks(
  input: CaseInput,
  today: string,
  context: CheckContext = {},
): CheckReport {
  const policy = context.policy ?? PROPOSED_VERIFICATION_POLICY;
  const findings: Finding[] = [];
  const add: Add = (code, severity, kind, msg) => {
    findings.push({ code, severity, kind, message: msg });
  };
  const byKind = new Map(input.documents.map((d) => [d.kind, d]));
  const latest = `${String(Number(today.slice(0, 4)) + policy.maxYearsAhead)}${today.slice(4)}`;

  const { vehicle } = input;
  const own: [boolean, string][] = [
    [text(input.driverName) === '', 'Enter your full name'],
    [normalisePlate(input.plateNumber) === '', 'Enter the number plate on your vehicle'],
    [
      text(vehicle.make) === '' || text(vehicle.model) === '' || vehicle.year <= 0,
      'Enter your vehicle’s make, model and year',
    ],
    [vehicle.passengerSeats <= 0, 'Enter how many passengers the vehicle seats, without you'],
  ];
  for (const [missing, message] of own) {
    if (missing) add('MISSING_DETAIL', 'blocker', null, message);
  }

  for (const kind of requiredDocuments(input.ownership)) {
    const rule = DOCUMENT_RULES[kind];
    const doc = byKind.get(kind);
    if (doc === undefined || doc.evidence === null) {
      add('MISSING_DOCUMENT', 'blocker', kind, `Add a photo of your ${rule.label.toLowerCase()}`);
      continue;
    }
    const { evidence } = doc;
    if (!policy.allowedMimeTypes.includes(evidence.mimeType)) {
      add('BAD_FILE_TYPE', 'blocker', kind, 'Use a JPEG, PNG or WebP photo, or a PDF');
    } else if (evidence.sizeBytes <= 0) {
      add('FILE_EMPTY', 'blocker', kind, 'That file is empty. Choose it again');
    } else if (evidence.sizeBytes > policy.maxEvidenceBytes) {
      const mb = String(Math.round(policy.maxEvidenceBytes / 1024 / 1024));
      add('FILE_TOO_LARGE', 'blocker', kind, `The file is over ${mb} MB. Take a smaller photo`);
    }

    for (const detail of rule.details) {
      const missing =
        detail === 'vehicle'
          ? doc.vehicle === null
          : detail === 'coversHire'
            ? doc.coversHire === null
            : text(doc[detail]) === '';
      if (missing) {
        add('MISSING_DETAIL', 'blocker', kind, `Fill in the ${DETAIL_WORDS[detail]} from it`);
      }
    }

    const issued = text(doc.issuedOn);
    const expires = text(doc.expiresOn);
    let datesOk = true;
    for (const [label, value] of [
      ['issue date', issued],
      ['expiry date', expires],
    ] as const) {
      if (value === '') continue;
      if (!isIsoDate(value) || value > latest) {
        datesOk = false;
        add('BAD_DATE', 'blocker', kind, `The ${label} is not a real date`);
      }
    }
    if (datesOk && issued !== '' && expires !== '' && expires < issued) {
      add('BAD_DATE', 'blocker', kind, 'It expires before it was issued. Check both dates');
    }
    if (datesOk && rule.expires && expires !== '') {
      const left = daysBetween(today, expires);
      if (left < 0) {
        add('DOCUMENT_EXPIRED', 'blocker', kind, `It ran out on ${expires}. Renew it first`);
      } else if (left < policy.minDaysLeftToApprove) {
        add(
          'EXPIRES_TOO_SOON',
          'blocker',
          kind,
          `It runs out in ${String(left)} days. Renew it before you apply`,
        );
      }
    }
    if (kind === 'insurance' && doc.coversHire === false) {
      add(
        'INSURANCE_NOT_FOR_HIRE',
        'blocker',
        kind,
        'The policy must cover carrying paying passengers. Ask your insurer',
      );
    }
  }

  checkPlates(input, byKind, add, context.platesInUse);
  checkNames(input, byKind, add);

  // The vehicle rules compare what the driver typed, so they wait until it is all typed.
  const application = own.some(([missing]) => missing) ? null : assembleApplication(input, byKind);
  let tier: TaxiTier | null = null;
  if (application !== null) {
    const assessment = assessDriverApplication(
      application,
      today,
      context.tierPolicy ?? PROPOSED_TIER_POLICY,
    );
    for (const problem of assessment.problems) {
      if (
        problem.code === 'VEHICLE_MISMATCH' ||
        problem.code === 'VEHICLE_TOO_OLD' ||
        problem.code === 'TOO_FEW_SEATS'
      ) {
        add(
          problem.code,
          'blocker',
          problem.code === 'VEHICLE_MISMATCH' ? 'registration' : null,
          problem.message,
        );
      }
    }
    tier = assessment.tier;
  }

  const ready = findings.every((f) => f.severity !== 'blocker');
  return { findings, ready, tier: ready ? tier : null };
}

const DETAIL_WORDS: Record<Detail, string> = {
  holderName: 'name',
  plateNumber: 'plate number',
  issuedOn: 'issue date',
  expiresOn: 'expiry date',
  coversHire: 'cover for carrying passengers',
  vehicle: 'make, model and year',
};

type Add = (code: FindingCode, severity: Severity, kind: DocumentKind | null, msg: string) => void;

/** Every document and the driver's own entry must show the same plate. */
function checkPlates(
  input: CaseInput,
  byKind: ReadonlyMap<DocumentKind, DocumentRecord>,
  add: Add,
  platesInUse: ReadonlySet<string> | undefined,
): void {
  const declared = normalisePlate(input.plateNumber);
  const seen: [DocumentKind, string][] = [];
  for (const [kind, doc] of byKind) {
    if (!DOCUMENT_RULES[kind].details.includes('plateNumber')) continue;
    const plate = normalisePlate(text(doc.plateNumber));
    if (plate !== '') seen.push([kind, plate]);
  }
  if (declared === '') return;
  for (const [kind, plate] of seen) {
    if (plate !== declared) {
      add(
        'PLATE_MISMATCH',
        'blocker',
        kind,
        `The plate here (${plate}) is not the plate you gave (${declared})`,
      );
    }
  }
  if (platesInUse?.has(declared) === true) {
    add(
      'PLATE_IN_USE',
      'review',
      null,
      'This plate is already approved for another driver. A person will ask about it',
    );
  }
}

function checkNames(
  input: CaseInput,
  byKind: ReadonlyMap<DocumentKind, DocumentRecord>,
  add: Add,
): void {
  const licence = text(byKind.get('driver_licence')?.holderName ?? null);
  if (licence !== '' && text(input.driverName) !== '' && !sameName(licence, input.driverName)) {
    add('NAME_MISMATCH', 'review', 'driver_licence', 'The name on the licence differs from yours');
  }
  const owner = text(byKind.get('registration')?.holderName ?? null);
  const insured = text(byKind.get('insurance')?.holderName ?? null);
  if (owner !== '' && insured !== '' && !sameName(owner, insured)) {
    add(
      'NAME_MISMATCH',
      'review',
      'insurance',
      'The insured name differs from the registered owner. A person will ask why',
    );
  }
  if (input.ownership === 'rented') {
    const giver = text(byKind.get('owner_permission')?.holderName ?? null);
    if (owner !== '' && giver !== '' && !sameName(owner, giver)) {
      add(
        'NAME_MISMATCH',
        'review',
        'owner_permission',
        'Permission is signed by someone other than the registered owner',
      );
    }
  }
}

/** Builds the sign-up application from the documents, once the ones it reads are filled in. */
function assembleApplication(
  input: CaseInput,
  byKind: ReadonlyMap<DocumentKind, DocumentRecord>,
): DriverApplication | null {
  const registration = byKind.get('registration');
  const insurance = byKind.get('insurance');
  if (
    registration === undefined ||
    registration.vehicle === null ||
    text(registration.plateNumber) === '' ||
    insurance === undefined ||
    insurance.coversHire === null ||
    !isIsoDate(text(insurance.expiresOn))
  ) {
    return null;
  }
  return {
    plateNumber: input.plateNumber,
    vehicle: input.vehicle,
    registration: { plateNumber: text(registration.plateNumber), ...registration.vehicle },
    insurance: { coversHire: insurance.coversHire, expiresOn: text(insurance.expiresOn) },
    ownership: input.ownership,
    ownerPermissionProvided: (byKind.get('owner_permission')?.evidence ?? null) !== null,
  } as const;
}

// -------------------------------------------------------------- case

export type CaseStatus = 'draft' | 'needs_changes' | 'in_review' | 'approved' | 'rejected';

export interface CaseEvent {
  readonly on: string;
  readonly type: 'submitted' | 'sent_back' | 'approved' | 'rejected' | 'reopened';
  /** "system" for automatic steps, otherwise the reviewer. */
  readonly by: string;
  readonly note: string;
}

export const REVIEW_CHECKLIST = [
  'documents_look_genuine',
  'plate_matches_vehicle_photo',
  'licence_photo_matches_driver',
  'insurer_confirmed_policy',
] as const;
export type ReviewItem = (typeof REVIEW_CHECKLIST)[number];

export const REVIEW_ITEM_TEXT: Readonly<Record<ReviewItem, string>> = Object.freeze({
  documents_look_genuine: 'The documents look genuine and unaltered',
  plate_matches_vehicle_photo: 'The plate in the vehicle photo matches the registration',
  licence_photo_matches_driver: 'The licence photo matches the driver',
  insurer_confirmed_policy: 'The insurer confirmed the policy is live and covers hire',
});

export interface Decision {
  readonly outcome: 'approve' | 'reject';
  readonly reviewer: string;
  readonly note: string;
  readonly confirmed: readonly ReviewItem[];
}

export interface VerificationCase {
  readonly status: CaseStatus;
  readonly input: CaseInput;
  readonly findings: readonly Finding[];
  readonly tier: TaxiTier | null;
  readonly history: readonly CaseEvent[];
}

export type VerificationErrorCode =
  'WRONG_STATE' | 'CHECKS_FAIL' | 'CHECKLIST_INCOMPLETE' | 'REVIEWER_REQUIRED' | 'NOTE_REQUIRED';

export interface VerificationError {
  readonly code: VerificationErrorCode;
  readonly message: string;
}

export function newCase(input: CaseInput): VerificationCase {
  return { status: 'draft', input, findings: [], tier: null, history: [] };
}

const wrongState = (c: VerificationCase, wanted: string): VerificationError => ({
  code: 'WRONG_STATE',
  message: `This application is ${c.status.replace('_', ' ')}, so it cannot be ${wanted}`,
});

/** Edits are only allowed before submission or after it was sent back. */
export function editCase(
  c: VerificationCase,
  input: CaseInput,
): Result<VerificationCase, VerificationError> {
  if (c.status !== 'draft' && c.status !== 'needs_changes') return err(wrongState(c, 'changed'));
  return ok({ ...c, input });
}

/**
 * Sends the application on. The checks decide where it goes: blockers send it back to the
 * driver at once with the reasons; otherwise it waits for a person.
 */
export function submitCase(
  c: VerificationCase,
  today: string,
  context: CheckContext = {},
): Result<VerificationCase, VerificationError> {
  if (c.status !== 'draft' && c.status !== 'needs_changes') return err(wrongState(c, 'submitted'));
  const report = runAutomatedChecks(c.input, today, context);
  const history = [
    ...c.history,
    { on: today, type: 'submitted', by: 'system', note: '' } satisfies CaseEvent,
  ];
  if (!report.ready) {
    const blockers = report.findings.filter((f) => f.severity === 'blocker').length;
    return ok({
      ...c,
      status: 'needs_changes',
      findings: report.findings,
      tier: null,
      history: [
        ...history,
        { on: today, type: 'sent_back', by: 'system', note: `${String(blockers)} to fix` },
      ],
    });
  }
  return ok({ ...c, status: 'in_review', findings: report.findings, tier: report.tier, history });
}

/**
 * A reviewer's decision. Approval re-runs the checks (a document may have lapsed while the
 * application waited) and needs every item on the checklist confirmed.
 */
export function decideCase(
  c: VerificationCase,
  decision: Decision,
  today: string,
  context: CheckContext = {},
): Result<VerificationCase, VerificationError> {
  if (c.status !== 'in_review') return err(wrongState(c, 'decided'));
  if (decision.reviewer.trim() === '') {
    return err({ code: 'REVIEWER_REQUIRED', message: 'Say who is making this decision' });
  }
  if (decision.outcome === 'reject') {
    if (decision.note.trim() === '') {
      return err({ code: 'NOTE_REQUIRED', message: 'Give the driver the reason for rejecting' });
    }
    return ok({
      ...c,
      status: 'rejected',
      history: [
        ...c.history,
        { on: today, type: 'rejected', by: decision.reviewer, note: decision.note.trim() },
      ],
    });
  }
  const missing = REVIEW_CHECKLIST.filter((item) => !decision.confirmed.includes(item));
  if (missing.length > 0) {
    return err({
      code: 'CHECKLIST_INCOMPLETE',
      message: `Confirm: ${missing.map((m) => REVIEW_ITEM_TEXT[m].toLowerCase()).join('; ')}`,
    });
  }
  const report = runAutomatedChecks(c.input, today, context);
  if (!report.ready) {
    return err({ code: 'CHECKS_FAIL', message: 'The automatic checks no longer pass' });
  }
  return ok({
    ...c,
    status: 'approved',
    findings: report.findings,
    tier: report.tier,
    history: [
      ...c.history,
      { on: today, type: 'approved', by: decision.reviewer, note: decision.note.trim() },
    ],
  });
}

/** Lets a suspended or rejected driver correct their documents and apply again. */
export function reopenCase(
  c: VerificationCase,
  today: string,
): Result<VerificationCase, VerificationError> {
  if (c.status !== 'approved' && c.status !== 'rejected') return err(wrongState(c, 'reopened'));
  return ok({
    ...c,
    status: 'draft',
    tier: null,
    history: [...c.history, { on: today, type: 'reopened', by: 'system', note: '' }],
  });
}

// ----------------------------------------------------------- standing

export type Standing =
  | { readonly state: 'not_verified'; readonly canTakeRides: false }
  | { readonly state: 'active'; readonly canTakeRides: true; readonly expiring: readonly Expiry[] }
  | {
      readonly state: 'suspended';
      readonly canTakeRides: false;
      readonly lapsed: readonly Expiry[];
    };

export interface Expiry {
  readonly kind: DocumentKind;
  readonly expiresOn: string;
  /** Negative once it has lapsed. */
  readonly daysLeft: number;
}

/** Every expiring document, soonest first. */
export function expiries(c: VerificationCase, today: string): Expiry[] {
  return c.input.documents
    .flatMap((doc): Expiry[] => {
      const on = text(doc.expiresOn);
      if (!DOCUMENT_RULES[doc.kind].expires || !isIsoDate(on)) return [];
      return [{ kind: doc.kind, expiresOn: on, daysLeft: daysBetween(today, on) }];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/**
 * Whether a driver may take rides today. This is how suspension is automatic: an approved driver
 * is suspended the day any document runs out, with no one needing to notice. `expiring` lists the
 * documents inside the reminder window so the app can say what to renew.
 */
export function standing(
  c: VerificationCase,
  today: string,
  policy: VerificationPolicy = PROPOSED_VERIFICATION_POLICY,
): Standing {
  if (c.status !== 'approved') return { state: 'not_verified', canTakeRides: false };
  const all = expiries(c, today);
  const lapsed = all.filter((e) => e.daysLeft < 0);
  if (lapsed.length > 0) return { state: 'suspended', canTakeRides: false, lapsed };
  const window = Math.max(...policy.reminderDays);
  return { state: 'active', canTakeRides: true, expiring: all.filter((e) => e.daysLeft <= window) };
}

/** Reminders to send today: one per document on each of the policy's reminder days. */
export function remindersDue(
  c: VerificationCase,
  today: string,
  policy: VerificationPolicy = PROPOSED_VERIFICATION_POLICY,
): Expiry[] {
  if (c.status !== 'approved') return [];
  return expiries(c, today).filter((e) => policy.reminderDays.includes(e.daysLeft));
}
