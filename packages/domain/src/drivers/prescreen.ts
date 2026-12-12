import type { TaxiTier } from '../taxi/tiers.ts';
import type { DocumentKind } from './documents.ts';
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
 * Driver paper pre-screen.
 *
 * Grenada has no public service that confirms a plate or an insurance policy (see
 * docs/adr/0010-driver-verification.md), so nothing here proves a document is genuine. What it does is
 * everything a computer can do before a person looks: each paper must be attached, a usable file, in
 * date, and agree with the others on plate, name and cover. It runs in the driver's browser as they
 * fill in the form, and the same checks can run on the server. Staff still read each original, enter the
 * expiry date themselves and decide (docs/adr/0006-driver-vetting.md); standing after approval is
 * `assessStanding` in standing.ts.
 */

/** The same papers the API vets (documents.ts), so the form and the server agree on the list. */
export type PaperKind = DocumentKind;

/** The file a driver attached. Only its description is kept here; the bytes live in storage. */
export interface Evidence {
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

/** What a driver typed from a document, next to the photo of it. `null` means not given yet. */
export interface PaperRecord {
  readonly kind: PaperKind;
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

export function blankPaper(kind: PaperKind): PaperRecord {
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

export interface PaperRule {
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
export const PAPER_RULES: Readonly<Record<PaperKind, PaperRule>> = Object.freeze({
  vehicle_registration: {
    label: 'Vehicle registration',
    details: ['holderName', 'plateNumber', 'vehicle', 'expiresOn'],
    expires: true,
    rentedOnly: false,
  },
  hire_insurance: {
    label: 'Insurance certificate',
    details: ['holderName', 'plateNumber', 'expiresOn', 'coversHire'],
    expires: true,
    rentedOnly: false,
  },
  driving_licence: {
    label: 'Driver’s licence',
    details: ['holderName', 'expiresOn'],
    expires: true,
    rentedOnly: false,
  },
  driver_photo: {
    label: 'Photo of you',
    details: [],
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

export const PAPER_ORDER: readonly PaperKind[] = [
  'vehicle_registration',
  'hire_insurance',
  'driving_licence',
  'driver_photo',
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
  readonly kind: PaperKind | null;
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
  readonly documents: readonly PaperRecord[];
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

export function requiredPapers(ownership: 'owned' | 'rented'): PaperKind[] {
  return PAPER_ORDER.filter((k) => !PAPER_RULES[k].rentedOnly || ownership === 'rented');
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

  for (const kind of requiredPapers(input.ownership)) {
    const rule = PAPER_RULES[kind];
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
    if (kind === 'hire_insurance' && doc.coversHire === false) {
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
          problem.code === 'VEHICLE_MISMATCH' ? 'vehicle_registration' : null,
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

type Add = (code: FindingCode, severity: Severity, kind: PaperKind | null, msg: string) => void;

/** Every document and the driver's own entry must show the same plate. */
function checkPlates(
  input: CaseInput,
  byKind: ReadonlyMap<PaperKind, PaperRecord>,
  add: Add,
  platesInUse: ReadonlySet<string> | undefined,
): void {
  const declared = normalisePlate(input.plateNumber);
  const seen: [PaperKind, string][] = [];
  for (const [kind, doc] of byKind) {
    if (!PAPER_RULES[kind].details.includes('plateNumber')) continue;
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

function checkNames(input: CaseInput, byKind: ReadonlyMap<PaperKind, PaperRecord>, add: Add): void {
  const licence = text(byKind.get('driving_licence')?.holderName ?? null);
  if (licence !== '' && text(input.driverName) !== '' && !sameName(licence, input.driverName)) {
    add('NAME_MISMATCH', 'review', 'driving_licence', 'The name on the licence differs from yours');
  }
  const owner = text(byKind.get('vehicle_registration')?.holderName ?? null);
  const insured = text(byKind.get('hire_insurance')?.holderName ?? null);
  if (owner !== '' && insured !== '' && !sameName(owner, insured)) {
    add(
      'NAME_MISMATCH',
      'review',
      'hire_insurance',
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
  byKind: ReadonlyMap<PaperKind, PaperRecord>,
): DriverApplication | null {
  const registration = byKind.get('vehicle_registration');
  const insurance = byKind.get('hire_insurance');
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

export interface PaperExpiry {
  readonly kind: PaperKind;
  readonly expiresOn: string;
  /** Negative once it has lapsed. */
  readonly daysLeft: number;
}

/** The dates the driver typed, soonest first, so the form can show when each paper runs out. */
export function paperExpiries(input: CaseInput, today: string): PaperExpiry[] {
  return input.documents
    .flatMap((doc): PaperExpiry[] => {
      const on = text(doc.expiresOn);
      if (!PAPER_RULES[doc.kind].expires || !isIsoDate(on)) return [];
      return [{ kind: doc.kind, expiresOn: on, daysLeft: daysBetween(today, on) }];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
