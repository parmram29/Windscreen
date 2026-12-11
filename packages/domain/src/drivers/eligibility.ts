import type { TaxiTier } from '../taxi/tiers.ts';

export type VehicleClass = 'standard' | 'luxury';

export interface Vehicle {
  readonly make: string;
  readonly model: string;
  readonly year: number;
  /** Passenger seats, not counting the driver. */
  readonly passengerSeats: number;
  readonly vehicleClass: VehicleClass;
}

/** What the applicant declares and uploads. Documents are checked by a person before approval. */
export interface DriverApplication {
  readonly plateNumber: string;
  readonly vehicle: Vehicle;
  /** Details as printed on the vehicle's registration certificate. */
  readonly registration: {
    readonly plateNumber: string;
    readonly make: string;
    readonly model: string;
    readonly year: number;
  };
  readonly insurance: {
    /** The policy covers carrying paying passengers (hire), not only private use. */
    readonly coversHire: boolean;
    /** Last day of cover, YYYY-MM-DD. */
    readonly expiresOn: string;
  };
  readonly ownership: 'owned' | 'rented';
  /** For a rented vehicle, written permission from the owner to use it as a taxi. */
  readonly ownerPermissionProvided: boolean;
}

export type EligibilityProblemCode =
  | 'PLATE_MISMATCH'
  | 'VEHICLE_MISMATCH'
  | 'INSURANCE_NOT_FOR_HIRE'
  | 'INSURANCE_EXPIRED'
  | 'OWNER_PERMISSION_MISSING'
  | 'VEHICLE_TOO_OLD'
  | 'TOO_FEW_SEATS';

export interface EligibilityProblem {
  readonly code: EligibilityProblemCode;
  readonly message: string;
}

export interface Eligibility {
  readonly eligible: boolean;
  /** The highest tier the vehicle qualifies for, or null when it qualifies for none. */
  readonly tier: TaxiTier | null;
  readonly problems: readonly EligibilityProblem[];
}

/**
 * Thresholds that decide which tier a vehicle joins. These are proposals awaiting a decision,
 * listed in the README's open items; change them here and every check follows.
 */
export interface TierPolicy {
  readonly maxVehicleAgeYears: number;
  readonly minStandardSeats: number;
  readonly minXlSeats: number;
  readonly maxDeluxeAgeYears: number;
}

export const PROPOSED_TIER_POLICY: TierPolicy = Object.freeze({
  maxVehicleAgeYears: 15,
  minStandardSeats: 4,
  minXlSeats: 6,
  maxDeluxeAgeYears: 5,
});

/** Grenadian plates are written with varying spaces and dashes ("H 1234", "H-1234"). */
export function normalisePlate(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

const sameText = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Checks an application against the sign-up rules: the plate and vehicle must match the
 * registration exactly, insurance must cover hire and be in date, and a rented vehicle needs the
 * owner's permission. The vehicle's age, seats and class then set its tier.
 */
export function assessDriverApplication(
  application: DriverApplication,
  today: string,
  policy: TierPolicy = PROPOSED_TIER_POLICY,
): Eligibility {
  const problems: EligibilityProblem[] = [];
  const { vehicle, registration, insurance } = application;

  if (normalisePlate(application.plateNumber) !== normalisePlate(registration.plateNumber)) {
    problems.push({ code: 'PLATE_MISMATCH', message: 'The plate does not match the registration' });
  }
  if (
    !sameText(vehicle.make, registration.make) ||
    !sameText(vehicle.model, registration.model) ||
    vehicle.year !== registration.year
  ) {
    problems.push({
      code: 'VEHICLE_MISMATCH',
      message: 'Make, model and year must match the registration exactly',
    });
  }
  if (!insurance.coversHire) {
    problems.push({
      code: 'INSURANCE_NOT_FOR_HIRE',
      message: 'The insurance must cover carrying paying passengers',
    });
  }
  if (insurance.expiresOn < today) {
    problems.push({ code: 'INSURANCE_EXPIRED', message: 'The insurance has expired' });
  }
  if (application.ownership === 'rented' && !application.ownerPermissionProvided) {
    problems.push({
      code: 'OWNER_PERMISSION_MISSING',
      message: "A rented vehicle needs the owner's written permission",
    });
  }

  const age = Number(today.slice(0, 4)) - vehicle.year;
  if (age > policy.maxVehicleAgeYears) {
    problems.push({
      code: 'VEHICLE_TOO_OLD',
      message: `Vehicles must be ${String(policy.maxVehicleAgeYears)} years old or newer`,
    });
  }
  if (vehicle.passengerSeats < policy.minStandardSeats) {
    problems.push({
      code: 'TOO_FEW_SEATS',
      message: `Vehicles need at least ${String(policy.minStandardSeats)} passenger seats`,
    });
  }

  const eligible = problems.length === 0;
  return { eligible, tier: eligible ? tierFor(vehicle, age, policy) : null, problems };
}

function tierFor(vehicle: Vehicle, age: number, policy: TierPolicy): TaxiTier {
  if (vehicle.passengerSeats >= policy.minXlSeats) return 'xl';
  if (vehicle.vehicleClass === 'luxury' && age <= policy.maxDeluxeAgeYears) return 'deluxe';
  return 'standard';
}
