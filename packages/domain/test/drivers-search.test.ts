import { describe, expect, it } from 'vitest';
import {
  assessDriverApplication,
  DomainError,
  planTrip,
  straightLineEstimator,
  UNSET_PRICING,
  xcd,
  type DriverApplication,
  type TaxiPricing,
} from '../src/index.ts';
import { realNetwork } from './fixtures.ts';

describe('assessDriverApplication', () => {
  const valid: DriverApplication = {
    plateNumber: 'h 1234',
    vehicle: {
      make: 'Toyota',
      model: 'Noah',
      year: 2022,
      passengerSeats: 7,
      vehicleClass: 'standard',
    },
    registration: { plateNumber: 'H-1234', make: 'TOYOTA', model: 'noah', year: 2022 },
    insurance: { coversHire: true, expiresOn: '2027-06-30' },
    ownership: 'owned',
    ownerPermissionProvided: false,
  };
  const today = '2027-01-10';

  it('accepts a matching, insured vehicle and places it by seats', () => {
    expect(assessDriverApplication(valid, today)).toEqual({
      eligible: true,
      tier: 'xl',
      problems: [],
    });
  });

  it('places a recent luxury car in Deluxe and an ordinary car in Standard', () => {
    const car = { ...valid.vehicle, passengerSeats: 4, model: 'Noah' };
    expect(
      assessDriverApplication({ ...valid, vehicle: { ...car, vehicleClass: 'luxury' } }, today)
        .tier,
    ).toBe('deluxe');
    expect(assessDriverApplication({ ...valid, vehicle: car }, today).tier).toBe('standard');
  });

  it('lists every reason an application fails', () => {
    const result = assessDriverApplication(
      {
        ...valid,
        plateNumber: 'H 9999',
        vehicle: { ...valid.vehicle, year: 2008, passengerSeats: 3 },
        insurance: { coversHire: false, expiresOn: '2026-12-31' },
        ownership: 'rented',
      },
      today,
    );
    expect(result.eligible).toBe(false);
    expect(result.tier).toBeNull();
    expect(result.problems.map((p) => p.code)).toEqual([
      'PLATE_MISMATCH',
      'VEHICLE_MISMATCH',
      'INSURANCE_NOT_FOR_HIRE',
      'INSURANCE_EXPIRED',
      'OWNER_PERMISSION_MISSING',
      'VEHICLE_TOO_OLD',
      'TOO_FEW_SEATS',
    ]);
  });

  it('accepts a rented car, such as a BYD, once the owner has given permission', () => {
    const rented = { ...valid, ownership: 'rented' as const, ownerPermissionProvided: true };
    expect(assessDriverApplication(rented, today).eligible).toBe(true);
  });
});

describe('planTrip', () => {
  const network = realNetwork();
  const day = { date: '2027-01-05', isPublicHoliday: false };
  const stGeorges = { position: { lat: 12.0525, lng: -61.753 }, placeNames: ["St. George's"] };
  const calliste = { position: { lat: 12.005, lng: -61.775 }, placeNames: ['Calliste'] };

  it('shows bus and every taxi tier side by side, with untaxed tiers marked unpriced', async () => {
    const plan = await planTrip(
      { network, pricing: UNSET_PRICING, estimator: straightLineEstimator },
      { origin: stGeorges, destination: calliste, day, options: {} },
    );
    expect(plan.bus.map((o) => o.match.route.code)).toEqual(['1C', '1GA']);
    expect(plan.bus[0]?.fare.total.cents).toBe(350);
    expect(plan.taxi.map((o) => o.tier)).toEqual(['standard', 'xl', 'deluxe']);
    expect(plan.taxi.every((o) => o.quote === null && o.notPriced !== null)).toBe(true);
    expect(plan.taxiThenBus).toEqual([]);
  });

  it('offers a taxi to the terminal when no bus passes the rider', async () => {
    const rates = {
      baseFare: xcd(5),
      perKm: xcd(2),
      perMinute: xcd(0.5),
      minimumFare: xcd(15),
      perHour: null,
    };
    const pricing: TaxiPricing = {
      tiers: { standard: rates, xl: rates, deluxe: rates },
      petFee: null,
    };
    const somewhereRural = {
      position: { lat: 12.1, lng: -61.7 },
      placeNames: ['Nowhere Junction'],
    };

    const plan = await planTrip(
      { network, pricing, estimator: straightLineEstimator },
      { origin: somewhereRural, destination: calliste, day, options: {} },
    );
    expect(plan.bus).toEqual([]);
    expect(plan.taxiThenBus).toHaveLength(1);
    const combined = plan.taxiThenBus[0]!;
    expect(combined.taxiTo.id).toBe('T-STG');
    expect(combined.bus.match.route.code).toBe('1C');
    expect(combined.total?.cents).toBe((combined.taxi.quote?.total.cents ?? 0) + 350);
  });

  it('rejects trips outside Grenada', async () => {
    await expect(
      planTrip(
        { network, pricing: UNSET_PRICING, estimator: straightLineEstimator },
        {
          origin: { position: { lat: 40.7, lng: -74 }, placeNames: [] },
          destination: calliste,
          day,
          options: {},
        },
      ),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
