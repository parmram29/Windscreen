import type { Violation } from '../shared/errors.ts';
import { TIER_PROFILES, type TaxiTier } from './tiers.ts';

export interface Pets {
  readonly count: number;
  readonly inCarrier: boolean;
}

export interface RideFor {
  readonly name: string;
  /** E.164 phone number, so the driver can reach the person being picked up. */
  readonly phone: string;
}

/** Options a rider can add to a taxi request. Each one is independent. */
export interface BookingOptions {
  readonly passengers: number;
  /** Pick-up time for "book for later"; absent means now. */
  readonly scheduledFor?: Date;
  /** "Book for someone": the person who will ride, when not the account holder. */
  readonly rideFor?: RideFor;
  readonly pets?: Pets;
  /** Number of riders sharing the fare, each paying their own share in the app. */
  readonly splitBetween?: number;
}

export interface BookingPolicy {
  readonly minLeadMinutes: number;
  readonly maxAdvanceDays: number;
  readonly maxPets: number;
}

/** Defaults chosen for review; see the README's open items. */
export const DEFAULT_BOOKING_POLICY: BookingPolicy = Object.freeze({
  minLeadMinutes: 30,
  maxAdvanceDays: 30,
  maxPets: 2,
});

const E164 = /^\+[1-9]\d{6,14}$/;
const MINUTE_MS = 60_000;

/** Checks a set of options against the tier and the booking policy. An empty list means valid. */
export function validateBookingOptions(
  tier: TaxiTier,
  options: BookingOptions,
  now: Date,
  policy: BookingPolicy = DEFAULT_BOOKING_POLICY,
): Violation[] {
  const violations: Violation[] = [];
  const seats = TIER_PROFILES[tier].passengerSeats;

  if (!Number.isInteger(options.passengers) || options.passengers < 1) {
    violations.push({ path: 'passengers', message: 'At least one passenger is needed' });
  } else if (options.passengers > seats) {
    violations.push({
      path: 'passengers',
      message: `${TIER_PROFILES[tier].label} seats ${String(seats)}; choose XL for more`,
    });
  }

  if (options.scheduledFor !== undefined) {
    const lead = (options.scheduledFor.getTime() - now.getTime()) / MINUTE_MS;
    if (Number.isNaN(lead) || lead < policy.minLeadMinutes) {
      violations.push({
        path: 'scheduledFor',
        message: `Book at least ${String(policy.minLeadMinutes)} minutes ahead`,
      });
    } else if (lead > policy.maxAdvanceDays * 24 * 60) {
      violations.push({
        path: 'scheduledFor',
        message: `Book no more than ${String(policy.maxAdvanceDays)} days ahead`,
      });
    }
  }

  if (options.rideFor !== undefined) {
    if (options.rideFor.name.trim().length === 0) {
      violations.push({ path: 'rideFor.name', message: "Add the rider's name" });
    }
    if (!E164.test(options.rideFor.phone)) {
      violations.push({ path: 'rideFor.phone', message: 'Use a full number such as +14734401234' });
    }
  }

  if (options.pets !== undefined) {
    const { count } = options.pets;
    if (!Number.isInteger(count) || count < 1 || count > policy.maxPets) {
      violations.push({
        path: 'pets.count',
        message: `Bring between 1 and ${String(policy.maxPets)} pets`,
      });
    }
  }

  if (options.splitBetween !== undefined) {
    const n = options.splitBetween;
    if (!Number.isInteger(n) || n < 2 || n > options.passengers) {
      violations.push({
        path: 'splitBetween',
        message: 'A fare is split between 2 or more of the passengers riding',
      });
    }
  }

  return violations;
}
