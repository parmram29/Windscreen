import { describe, expect, it } from 'vitest';
import {
  add,
  quoteHourly,
  quoteTrip,
  UNSET_PRICING,
  validateBookingOptions,
  xcd,
  type TaxiPricing,
  type TierRates,
} from '../src/index.ts';

/** Test rates only. Real rates are not decided yet and live in configuration, not code. */
const rates: TierRates = {
  baseFare: xcd(5),
  perKm: xcd(2),
  perMinute: xcd(0.5),
  minimumFare: xcd(15),
  perHour: xcd(80),
};
const pricing: TaxiPricing = {
  tiers: { standard: rates, xl: rates, deluxe: rates },
  petFee: xcd(10),
};

describe('quoteTrip', () => {
  it('breaks the fare into base, distance and time, and the driver keeps all of it', () => {
    const result = quoteTrip(
      pricing,
      'standard',
      { distanceMeters: 12_340, durationSeconds: 1_501 },
      {},
    );
    if (!result.ok) throw new Error('expected a quote');
    const quote = result.value;

    // 12.4 km (rounded up to the next 0.1 km) and 26 min (rounded up to the next minute).
    expect(quote.lines.map((l) => [l.kind, l.amount.cents])).toEqual([
      ['base', 500],
      ['distance', 2_480],
      ['time', 1_300],
    ]);
    expect(quote.lines[1]?.label).toBe('12.4 km at EC$2.00 per km');
    expect(quote.total.cents).toBe(4_280);
    expect(quote.commission.cents).toBe(0);
    expect(quote.driverReceives).toEqual(quote.total);
  });

  it('tops a short trip up to the minimum fare, as its own line', () => {
    const result = quoteTrip(
      pricing,
      'standard',
      { distanceMeters: 800, durationSeconds: 120 },
      {},
    );
    if (!result.ok) throw new Error('expected a quote');
    expect(result.value.total.cents).toBe(1_500);
    expect(result.value.lines.at(-1)?.kind).toBe('minimum-fare-top-up');
  });

  it('adds the pet fee and splits the total exactly', () => {
    const result = quoteTrip(
      pricing,
      'xl',
      { distanceMeters: 10_000, durationSeconds: 1_200 },
      { pets: { count: 1, inCarrier: true }, splitBetween: 3 },
    );
    if (!result.ok) throw new Error('expected a quote');
    const { total, shares, lines } = result.value;
    expect(lines.at(-1)).toMatchObject({ kind: 'pets', amount: { cents: 1_000 } });
    expect(shares).toHaveLength(3);
    expect(add(...shares)).toEqual(total);
  });

  it('refuses to invent a price and names each missing rate', () => {
    const result = quoteTrip(
      UNSET_PRICING,
      'deluxe',
      { distanceMeters: 5_000, durationSeconds: 600 },
      { pets: { count: 1, inCarrier: false } },
    );
    expect(result).toEqual({
      ok: false,
      error: {
        reason: 'PRICING_NOT_CONFIGURED',
        missing: [
          'tiers.deluxe.baseFare',
          'tiers.deluxe.perKm',
          'tiers.deluxe.perMinute',
          'tiers.deluxe.minimumFare',
          'petFee',
        ],
      },
    });
  });
});

describe('quoteHourly', () => {
  it('charges whole hours at the hourly rate', () => {
    const result = quoteHourly(pricing, 'standard', 3, {});
    expect(result.ok && result.value.total.cents).toBe(24_000);
    expect(() => quoteHourly(pricing, 'standard', 0, {})).toThrow(RangeError);
  });

  it('is not priced while the hourly rate is unset', () => {
    expect(quoteHourly(UNSET_PRICING, 'xl', 2, {}).ok).toBe(false);
  });
});

describe('validateBookingOptions', () => {
  const now = new Date('2027-01-10T12:00:00Z');

  it('accepts a plain ride now', () => {
    expect(validateBookingOptions('standard', { passengers: 2 }, now)).toEqual([]);
  });

  it('sends large groups to XL', () => {
    expect(validateBookingOptions('standard', { passengers: 5 }, now)[0]?.path).toBe('passengers');
    expect(validateBookingOptions('xl', { passengers: 5 }, now)).toEqual([]);
  });

  it('needs later bookings to be at least 30 minutes and at most 30 days ahead', () => {
    const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
    expect(
      validateBookingOptions('standard', { passengers: 1, scheduledFor: at(10) }, now),
    ).toHaveLength(1);
    expect(
      validateBookingOptions('standard', { passengers: 1, scheduledFor: at(60) }, now),
    ).toEqual([]);
    expect(
      validateBookingOptions('standard', { passengers: 1, scheduledFor: at(31 * 24 * 60) }, now),
    ).toHaveLength(1);
  });

  it('needs a name and a full phone number when booking for someone else', () => {
    const fields = validateBookingOptions(
      'standard',
      { passengers: 1, rideFor: { name: ' ', phone: '4401234' } },
      now,
    ).map((v) => v.path);
    expect(fields).toEqual(['rideFor.name', 'rideFor.phone']);
    expect(
      validateBookingOptions(
        'standard',
        { passengers: 1, rideFor: { name: 'Ana', phone: '+14734401234' } },
        now,
      ),
    ).toEqual([]);
  });

  it('limits pets and only splits between riders who are in the car', () => {
    const v = validateBookingOptions(
      'standard',
      { passengers: 2, pets: { count: 3, inCarrier: true }, splitBetween: 3 },
      now,
    );
    expect(v.map((x) => x.path)).toEqual(['pets.count', 'splitBetween']);
  });
});
