import type { Money } from '../money/money.ts';
import type { TaxiTier } from './tiers.ts';

/**
 * Rates for one tier. Every rate is `null` until the project sets it: Windscreen never invents a
 * price. A quote that needs a rate that is still null comes back as "not priced yet" instead.
 */
export interface TierRates {
  readonly baseFare: Money | null;
  readonly perKm: Money | null;
  readonly perMinute: Money | null;
  /** Lowest fare for a trip, however short. */
  readonly minimumFare: Money | null;
  /** Price of one hour of hourly hire. */
  readonly perHour: Money | null;
}

export interface TaxiPricing {
  readonly tiers: Readonly<Record<TaxiTier, TierRates>>;
  /** Added once per trip when the rider brings a pet. */
  readonly petFee: Money | null;
}

/** The flat fee a driver pays to use Windscreen. Drivers keep 100% of every fare. */
export interface DriverServiceFee {
  readonly amount: Money | null;
  readonly period: 'week' | 'month' | null;
}

const UNSET_RATES: TierRates = Object.freeze({
  baseFare: null,
  perKm: null,
  perMinute: null,
  minimumFare: null,
  perHour: null,
});

/** Pricing as it stands today: nothing has been decided, so nothing is priced. */
export const UNSET_PRICING: TaxiPricing = Object.freeze({
  tiers: Object.freeze({ standard: UNSET_RATES, xl: UNSET_RATES, deluxe: UNSET_RATES }),
  petFee: null,
});
