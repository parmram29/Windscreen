import { add, xcd, ZERO, type Money } from '../money/money.ts';
import type { BusNetwork, BusRoute } from './types.ts';

/** Every route costs EC$1.00 more on Sundays and public holidays (Transport Commission, 2027). */
export const SUNDAY_AND_HOLIDAY_SURCHARGE: Money = xcd(1);

export interface BusFare {
  readonly baseFare: Money;
  readonly surcharge: Money;
  readonly total: Money;
  /**
   * True when the trip is before the feed's fares take effect. The fare shown is then the 2027
   * fare, which is at most EC$1.00 above the fare actually charged on that day.
   */
  readonly isEstimate: boolean;
}

export interface FareDay {
  /** Calendar date in Grenada, YYYY-MM-DD. */
  readonly date: string;
  readonly isPublicHoliday: boolean;
}

/** Adult cash fare for one ride on `route` on a given day in Grenada. */
export function busFare(network: BusNetwork, route: BusRoute, day: FareDay): BusFare {
  const isSunday = new Date(`${day.date}T12:00:00Z`).getUTCDay() === 0;
  const surcharge = isSunday || day.isPublicHoliday ? SUNDAY_AND_HOLIDAY_SURCHARGE : ZERO;
  return {
    baseFare: route.adultFare,
    surcharge,
    total: add(route.adultFare, surcharge),
    isEstimate: day.date < network.faresEffectiveFrom,
  };
}

/** Grenada keeps UTC-4 all year, but the zone database is used so this stays right if that changes. */
export function grenadaDate(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Grenada',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}
