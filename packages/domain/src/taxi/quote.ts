import { add, fromCents, multiply, split, ZERO, type Money } from '../money/money.ts';
import { err, ok, type Result } from '../shared/result.ts';
import type { BookingOptions } from './booking-options.ts';
import type { TaxiPricing, TierRates } from './pricing.ts';
import type { TaxiTier } from './tiers.ts';

export type FareLineKind = 'base' | 'distance' | 'time' | 'pets' | 'minimum-fare-top-up' | 'hours';

/** One line of a quote or receipt, so the rider sees exactly how the fare is made up. */
export interface FareLine {
  readonly kind: FareLineKind;
  /** Plain description such as "12.4 km at EC$2.00 per km". */
  readonly label: string;
  readonly amount: Money;
}

export interface TaxiQuote {
  readonly tier: TaxiTier;
  readonly lines: readonly FareLine[];
  readonly total: Money;
  /** Always zero: Windscreen takes no commission. Shown so riders and drivers can see it. */
  readonly commission: Money;
  /** What the driver keeps, which is the whole fare. */
  readonly driverReceives: Money;
  /** Each rider's share when the fare is split; one share when it is not. */
  readonly shares: readonly Money[];
}

export interface NotPriced {
  readonly reason: 'PRICING_NOT_CONFIGURED';
  /** The rates that still need a value before this trip can be priced. */
  readonly missing: readonly string[];
}

export interface TripMeasure {
  readonly distanceMeters: number;
  readonly durationSeconds: number;
}

/** Prices a point-to-point trip from the tier's rates: base + per km + per minute, plus extras. */
export function quoteTrip(
  pricing: TaxiPricing,
  tier: TaxiTier,
  trip: TripMeasure,
  options: Pick<BookingOptions, 'pets' | 'splitBetween'>,
): Result<TaxiQuote, NotPriced> {
  const rates = pricing.tiers[tier];
  const missing = missingRates(rates, ['baseFare', 'perKm', 'perMinute', 'minimumFare'], tier);
  if (options.pets !== undefined && pricing.petFee === null) missing.push('petFee');
  if (missing.length > 0) return err({ reason: 'PRICING_NOT_CONFIGURED', missing });

  // Checked above; the non-null assertions below are guarded by `missing`.
  const base = rates.baseFare as Money;
  const perKm = rates.perKm as Money;
  const perMinute = rates.perMinute as Money;
  const minimum = rates.minimumFare as Money;

  // Distance is billed in tenths of a kilometre and time in whole minutes, rounded up,
  // so the receipt figures multiply out exactly.
  const tenthsOfKm = Math.ceil(Math.max(0, trip.distanceMeters) / 100);
  const minutes = Math.ceil(Math.max(0, trip.durationSeconds) / 60);
  const km = tenthsOfKm / 10;

  const lines: FareLine[] = [
    { kind: 'base', label: 'Base fare', amount: base },
    {
      kind: 'distance',
      label: `${km.toFixed(1)} km at ${formatRate(perKm)} per km`,
      amount: multiply(perKm, km),
    },
    {
      kind: 'time',
      label: `${String(minutes)} min at ${formatRate(perMinute)} per minute`,
      amount: multiply(perMinute, minutes),
    },
  ];

  const metered = add(...lines.map((line) => line.amount));
  if (metered.cents < minimum.cents) {
    lines.push({
      kind: 'minimum-fare-top-up',
      label: 'Brings the fare up to the minimum fare',
      amount: fromCents(minimum.cents - metered.cents),
    });
  }
  if (options.pets !== undefined) {
    lines.push({ kind: 'pets', label: 'Pet fee', amount: pricing.petFee as Money });
  }

  return ok(finalise(tier, lines, options.splitBetween));
}

/** Prices hourly hire: a whole number of hours at the tier's hourly rate. */
export function quoteHourly(
  pricing: TaxiPricing,
  tier: TaxiTier,
  hours: number,
  options: Pick<BookingOptions, 'pets' | 'splitBetween'>,
): Result<TaxiQuote, NotPriced> {
  if (!Number.isInteger(hours) || hours < 1) {
    throw new RangeError('Hourly hire is booked in whole hours, at least 1');
  }
  const missing = missingRates(pricing.tiers[tier], ['perHour'], tier);
  if (options.pets !== undefined && pricing.petFee === null) missing.push('petFee');
  if (missing.length > 0) return err({ reason: 'PRICING_NOT_CONFIGURED', missing });

  const perHour = pricing.tiers[tier].perHour as Money;
  const lines: FareLine[] = [
    {
      kind: 'hours',
      label: `${String(hours)} h at ${formatRate(perHour)} per hour`,
      amount: multiply(perHour, hours),
    },
  ];
  if (options.pets !== undefined) {
    lines.push({ kind: 'pets', label: 'Pet fee', amount: pricing.petFee as Money });
  }
  return ok(finalise(tier, lines, options.splitBetween));
}

function finalise(tier: TaxiTier, lines: FareLine[], splitBetween: number | undefined): TaxiQuote {
  const total = add(...lines.map((line) => line.amount));
  return {
    tier,
    lines,
    total,
    commission: ZERO,
    driverReceives: total,
    shares: split(total, splitBetween ?? 1),
  };
}

function missingRates(
  rates: TierRates,
  keys: readonly (keyof TierRates)[],
  tier: TaxiTier,
): string[] {
  return keys.filter((key) => rates[key] === null).map((key) => `tiers.${tier}.${key}`);
}

function formatRate(rate: Money): string {
  return `EC$${(rate.cents / 100).toFixed(2)}`;
}
