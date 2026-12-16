import {
  assessDriverApplication,
  normalisePlate,
  PROPOSED_TIER_POLICY,
  type EligibilityProblemCode,
  type TaxiTier,
} from '@windscreen/domain';

/** What the driver has typed so far. Everything is text until it is checked. */
export interface DriverForm {
  readonly plate: string;
  readonly make: string;
  readonly model: string;
  readonly year: string;
  readonly seats: string;
  readonly vehicleClass: 'standard' | 'luxury';
  readonly regPlate: string;
  readonly regMake: string;
  readonly regModel: string;
  readonly regYear: string;
  readonly coversHire: boolean;
  readonly expiresOn: string;
  readonly rented: boolean;
  readonly permission: boolean;
}

export const EMPTY_FORM: DriverForm = {
  plate: '',
  make: '',
  model: '',
  year: '',
  seats: '',
  vehicleClass: 'standard',
  regPlate: '',
  regMake: '',
  regModel: '',
  regYear: '',
  coversHire: false,
  expiresOn: '',
  rented: false,
  permission: false,
};

export type RuleState = 'waiting' | 'pass' | 'fail';

export interface Rule {
  readonly code: EligibilityProblemCode;
  readonly title: string;
  readonly state: RuleState;
  /** Why it fails, from the domain rules. Empty unless the rule fails. */
  readonly message: string;
}

export interface DriverCheckResult {
  readonly rules: readonly Rule[];
  /** Set only when every rule passes. */
  readonly tier: TaxiTier | null;
}

const whole = (text: string): number | null =>
  /^\d{1,4}$/.test(text.trim()) ? Number(text) : null;
const filled = (...texts: string[]): boolean => texts.every((t) => t.trim() !== '');

/**
 * Runs the sign-up rules over a half-finished form. A rule stays "waiting" until the fields it
 * needs are filled in, so riders of the form are not shown red for things they have not typed.
 * The rules themselves come from the domain package; nothing is decided here.
 */
export function checkDriverForm(form: DriverForm, today: string): DriverCheckResult {
  const year = whole(form.year);
  const regYear = whole(form.regYear);
  const seats = whole(form.seats);

  const assessment = assessDriverApplication(
    {
      plateNumber: form.plate,
      vehicle: {
        make: form.make,
        model: form.model,
        year: year ?? 0,
        passengerSeats: seats ?? 0,
        vehicleClass: form.vehicleClass,
      },
      registration: {
        plateNumber: form.regPlate,
        make: form.regMake,
        model: form.regModel,
        year: regYear ?? 0,
      },
      insurance: { coversHire: form.coversHire, expiresOn: form.expiresOn },
      ownership: form.rented ? 'rented' : 'owned',
      ownerPermissionProvided: form.permission,
    },
    today,
  );
  const problems = new Map(assessment.problems.map((p) => [p.code, p.message]));

  const ready: Record<EligibilityProblemCode, boolean> = {
    PLATE_MISMATCH: normalisePlate(form.plate) !== '' && normalisePlate(form.regPlate) !== '',
    VEHICLE_MISMATCH:
      filled(form.make, form.model, form.regMake, form.regModel) &&
      year !== null &&
      regYear !== null,
    INSURANCE_NOT_FOR_HIRE: form.coversHire || form.expiresOn !== '' || form.plate !== '',
    INSURANCE_EXPIRED: form.expiresOn !== '',
    OWNER_PERMISSION_MISSING: form.rented,
    VEHICLE_TOO_OLD: year !== null,
    TOO_FEW_SEATS: seats !== null,
  };

  const titles: [EligibilityProblemCode, string][] = [
    ['PLATE_MISMATCH', 'Plate matches the registration'],
    ['VEHICLE_MISMATCH', 'Make, model and year match the registration'],
    [
      'VEHICLE_TOO_OLD',
      `Vehicle is ${String(PROPOSED_TIER_POLICY.maxVehicleAgeYears)} years old or newer`,
    ],
    ['TOO_FEW_SEATS', `At least ${String(PROPOSED_TIER_POLICY.minStandardSeats)} passenger seats`],
    ['INSURANCE_NOT_FOR_HIRE', 'Insurance covers paying passengers'],
    ['INSURANCE_EXPIRED', 'Insurance is in date'],
    ['OWNER_PERMISSION_MISSING', 'Owner’s written permission (rented vehicles)'],
  ];

  const rules = titles
    .filter(([code]) => code !== 'OWNER_PERMISSION_MISSING' || form.rented)
    .map(([code, title]): Rule => {
      const message = problems.get(code);
      const state: RuleState = !ready[code] ? 'waiting' : message === undefined ? 'pass' : 'fail';
      return { code, title, state, message: message ?? '' };
    });

  const allPass = rules.every((r) => r.state === 'pass');
  return { rules, tier: allPass && assessment.eligible ? assessment.tier : null };
}
