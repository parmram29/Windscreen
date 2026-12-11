import { DomainError, type TaxiPricing, type TravelEstimator } from '@windscreen/domain';
import { describe, expect, it } from 'vitest';
import type { Principal } from '../src/http/plugins/auth.ts';
import type { AuditEntry, AuditLog } from '../src/modules/audit/audit.service.ts';
import type {
  DriverProfile,
  DriverProfileRepository,
} from '../src/modules/drivers/driver-profiles.repository.ts';
import type { RideRepository, StoredRide } from '../src/modules/rides/rides.repository.ts';
import { RideService } from '../src/modules/rides/rides.service.ts';
import { NOW } from './harness.ts';

/**
 * Races the database tests cannot set up on demand, played out with a repository that answers
 * as it would when another request changes the ride between two reads.
 */

const atPickup = {
  id: '00000000-0000-4000-8000-000000000001',
  riderId: 'rider-1',
  driverId: 'driver-1',
  status: 'arrived',
  pin: '4071',
  pinAttempts: 4,
  version: 7,
} as unknown as StoredRide;

const driver: Principal = { userId: 'driver-1', roles: new Set(['driver']) };

function serviceWith(rides: Partial<RideRepository>) {
  const entries: AuditEntry[] = [];
  const audit: AuditLog = {
    record: (entry) => {
      entries.push(entry);
      return Promise.resolve();
    },
  };
  const profiles = {
    find: () => Promise.resolve({ status: 'active', tier: 'standard' } as DriverProfile),
  } as unknown as DriverProfileRepository;
  const service = new RideService({
    rides: rides as RideRepository,
    profiles,
    audit,
    estimator: {} as TravelEstimator,
    pricing: {} as TaxiPricing,
    now: () => NOW,
  });
  return { service, actions: () => entries.map((e) => e.action) };
}

async function refusal(promise: Promise<unknown>): Promise<DomainError> {
  const error: unknown = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return error as DomainError;
}

describe('a PIN try that loses a race', () => {
  it('reports the lock when another try used the last attempt first', async () => {
    let reads = 0;
    const { service, actions } = serviceWith({
      // First read: one try left. By the time this try is counted, another has used it.
      findById: () => {
        reads += 1;
        return Promise.resolve(reads === 1 ? atPickup : { ...atPickup, pinAttempts: 5 });
      },
      reservePinAttempt: () => Promise.resolve(null),
    });
    const error = await refusal(
      service.act(driver, atPickup.id, { type: 'start', pin: '0000' }, 'r'),
    );
    expect(error.code).toBe('PIN_LOCKED');
    // The try that used the last attempt records the lock; this one records nothing.
    expect(actions()).toEqual([]);
  });

  it('says the ride has moved on when it was started or cancelled in between', async () => {
    let reads = 0;
    const { service } = serviceWith({
      findById: () => {
        reads += 1;
        return Promise.resolve(reads === 1 ? atPickup : { ...atPickup, status: 'cancelled' });
      },
      reservePinAttempt: () => Promise.resolve(null),
    });
    const error = await refusal(
      service.act(driver, atPickup.id, { type: 'start', pin: '4071' }, 'r'),
    );
    expect(error.code).toBe('INVALID_TRANSITION');
  });
});

describe('a position sent as the ride ends', () => {
  it('is refused when the ride ended after the first status check', async () => {
    const accepted = { ...atPickup, status: 'accepted' } as StoredRide;
    const { service } = serviceWith({
      findById: () => Promise.resolve(accepted),
      // The repository's locked re-check sees the ride has ended.
      savePosition: () => Promise.resolve(false),
    });
    const error = await refusal(
      service.updateLocation(driver, accepted.id, { lat: 12.05, lng: -61.75 }),
    );
    expect(error.code).toBe('INVALID_TRANSITION');
  });
});
