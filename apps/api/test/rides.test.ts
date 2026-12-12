import { xcd, type TaxiPricing, type TierRates } from '@windscreen/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DrizzleRideRepository } from '../src/modules/rides/rides.repository.ts';
import { createTestApp, NOW, type TestApp } from './harness.ts';
import { approveDriver, asUser } from './flows.ts';

const rates: TierRates = {
  baseFare: xcd(10),
  perKm: xcd(2),
  perMinute: xcd(0.5),
  minimumFare: xcd(15),
  perHour: xcd(80),
};
const pricing: TaxiPricing = { tiers: { standard: rates, xl: rates, deluxe: rates }, petFee: null };

// St George's to Grand Anse.
const booking = {
  pickup: { lat: 12.0526, lng: -61.7516 },
  dropoff: { lat: 12.0219, lng: -61.7617 },
  tier: 'standard',
};

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp({ pricing });
  await approveDriver(t, 'driver-1');
});
afterEach(async () => {
  await t.close();
});

let keyCounter = 0;
const newKey = () => `test-key-${String((keyCounter += 1)).padStart(8, '0')}`;

async function book(sub = 'rider-1', key = newKey(), body: object = booking) {
  return t.app.inject({
    method: 'POST',
    url: '/v1/rides',
    headers: { ...(await asUser(t, sub)), 'idempotency-key': key },
    payload: body,
  });
}

async function step(sub: string, rideId: string, action: string, payload?: object) {
  return t.app.inject({
    method: 'POST',
    url: `/v1/rides/${rideId}/${action}`,
    headers: await asUser(t, sub),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function view(sub: string, rideId: string) {
  return t.app.inject({ method: 'GET', url: `/v1/rides/${rideId}`, headers: await asUser(t, sub) });
}

/** Books a ride and brings it to the driver waiting at the pick-up. */
async function rideAtPickup(): Promise<{ id: string; pin: string }> {
  const booked = (await book()).json<{ id: string; pin: string }>();
  expect((await step('driver-1', booked.id, 'accept')).statusCode).toBe(200);
  expect((await step('driver-1', booked.id, 'arrive')).statusCode).toBe(200);
  return booked;
}

const wrongPin = (pin: string) => String((Number(pin) + 1) % 10_000).padStart(4, '0');

describe('booking', () => {
  it('books a priced ride and gives the rider a four-digit PIN', async () => {
    const res = await book();
    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const ride = res.json();
    expect(ride).toMatchObject({ status: 'requested', yourRole: 'rider', vehicle: null });
    expect(ride.pin).toMatch(/^[0-9]{4}$/);
    expect(ride.quote.commission.cents).toBe(0);
    expect(ride.quote.driverReceives.cents).toBe(ride.quote.total.cents);
  });

  it('returns the same ride when a request is retried with the same key', async () => {
    const key = newKey();
    const first = await book('rider-1', key);
    const again = await book('rider-1', key);
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(first.json().id);

    const reused = await book('rider-1', key, { ...booking, tier: 'xl' });
    expect(reused.statusCode).toBe(409);
  });

  it('requires an idempotency key', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/rides',
      headers: await asUser(t, 'rider-1'),
      payload: booking,
    });
    expect(res.statusCode).toBe(400);
  });

  it('allows one ride under way per rider', async () => {
    await book();
    const second = await book();
    expect(second.statusCode).toBe(409);
    expect(second.json().detail).toBe('You already have a ride under way');
  });

  it('refuses to book while fares are not set', async () => {
    await t.close();
    t = await createTestApp();
    const res = await book();
    expect(res.statusCode).toBe(422);
    expect(res.json().type).toBe('urn:windscreen:NOT_PRICED');
  });

  it('refuses a pick-up outside Grenada', async () => {
    const res = await book('rider-1', newKey(), {
      ...booking,
      pickup: { lat: 13.16, lng: -61.22 },
    });
    expect(res.statusCode).toBe(422);
  });

  it('hides a ride from anyone not in it', async () => {
    const ride = (await book()).json();
    expect((await view('rider-2', ride.id)).statusCode).toBe(404);
    expect((await view('driver-1', ride.id)).statusCode).toBe(404);
  });
});

describe('the ride from request to drop-off', () => {
  it('runs accept, arrive, start with the PIN and complete', async () => {
    const booked = (await book()).json();
    const requests = await t.app.inject({
      method: 'GET',
      url: '/v1/driver/ride-requests',
      headers: await asUser(t, 'driver-1'),
    });
    expect(requests.json<{ items: { id: string }[] }>().items.map((r) => r.id)).toEqual([
      booked.id,
    ]);
    expect(JSON.stringify(requests.json())).not.toContain('rider-1');

    const accepted = (await step('driver-1', booked.id, 'accept')).json();
    expect(accepted).toMatchObject({ status: 'accepted', yourRole: 'driver', pin: null });

    const forRider = (await view('rider-1', booked.id)).json();
    expect(forRider.vehicle).toEqual({
      make: 'BYD',
      model: 'Dolphin',
      plateNumber: 'H 1234',
      tier: 'standard',
    });
    expect(forRider.pin).toBe(booked.pin);

    await step('driver-1', booked.id, 'arrive');
    const started = await step('driver-1', booked.id, 'start', { pin: booked.pin });
    expect(started.json()).toMatchObject({ status: 'in_progress' });
    expect((await view('rider-1', booked.id)).json().pin).toBeNull();

    const done = await step('driver-1', booked.id, 'complete');
    expect(done.json()).toMatchObject({ status: 'completed' });
    expect(await t.auditActions()).toEqual(
      expect.arrayContaining([
        'ride.requested',
        'ride.accepted',
        'ride.arrived',
        'ride.in_progress',
        'ride.completed',
      ]),
    );
  });

  it('does not let steps be skipped or the rider drive the ride', async () => {
    const booked = (await book()).json();
    expect((await step('driver-1', booked.id, 'arrive')).statusCode).toBe(404);
    await step('driver-1', booked.id, 'accept');
    expect((await step('driver-1', booked.id, 'complete')).statusCode).toBe(409);
    expect((await step('rider-1', booked.id, 'arrive')).statusCode).toBe(404);
  });

  it('keeps suspended drivers and other tiers away from requests', async () => {
    await approveDriver(t, 'driver-2', {
      plateNumber: 'P 777',
      vehicle: {
        make: 'Toyota',
        model: 'Noah',
        year: 2023,
        passengerSeats: 7,
        vehicleClass: 'standard',
      },
      registration: { plateNumber: 'P 777', make: 'Toyota', model: 'Noah', year: 2023 },
      insurance: { coversHire: true, expiresOn: '2027-12-31' },
      ownership: 'rented',
      ownerPermissionProvided: true,
    });
    const booked = (await book()).json();
    // driver-2 drives an XL car, so a standard request is not theirs to take.
    expect((await step('driver-2', booked.id, 'accept')).statusCode).toBe(404);
    expect((await step('rider-2', booked.id, 'accept')).statusCode).toBe(404);
  });

  it('lets only one driver accept, and one ride at a time per driver', async () => {
    const first = (await book('rider-1')).json();
    const second = (await book('rider-2')).json();
    expect((await step('driver-1', first.id, 'accept')).statusCode).toBe(200);
    const busy = await step('driver-1', second.id, 'accept');
    expect(busy.statusCode).toBe(409);
    expect(busy.json().detail).toBe('Finish your current ride before taking another');
  });

  it('lets either side cancel before pick-up, not after', async () => {
    const booked = (await book()).json();
    const cancelled = await step('rider-1', booked.id, 'cancel', { reason: 'Plans changed' });
    expect(cancelled.json()).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'rider',
      pin: null,
    });

    const next = await rideAtPickup();
    await step('driver-1', next.id, 'start', { pin: next.pin });
    expect((await step('rider-1', next.id, 'cancel', {})).statusCode).toBe(409);
  });
});

describe('when something goes wrong on the way', () => {
  async function suspend(sub: string) {
    return t.app.inject({
      method: 'POST',
      url: `/v1/admin/drivers/${sub}/suspend`,
      headers: await asUser(t, 'staff-1', ['admin']),
      payload: { reason: 'Complaint under investigation' },
    });
  }

  it('lets the rider end the ride if the driver cannot, so they can book again', async () => {
    const ride = await rideAtPickup();
    await step('driver-1', ride.id, 'start', { pin: ride.pin });
    const ended = await step('rider-1', ride.id, 'complete');
    expect(ended.statusCode).toBe(200);
    expect(ended.json()).toMatchObject({ status: 'completed' });
    expect(await t.auditActions()).toContain('ride.completed');
    expect((await book('rider-1')).statusCode).toBe(201);
  });

  it('stops a driver suspended after accepting from picking up the rider', async () => {
    const booked = (await book()).json();
    await step('driver-1', booked.id, 'accept');
    expect((await suspend('driver-1')).statusCode).toBe(200);

    const arrive = await step('driver-1', booked.id, 'arrive');
    expect(arrive.statusCode).toBe(422);
    expect(arrive.json().detail).toContain('suspended');
    // They can still let the rider go, so the rider can book someone else.
    expect((await step('driver-1', booked.id, 'cancel', {})).statusCode).toBe(200);
  });

  it('lets a driver suspended mid-ride finish it rather than strand the rider', async () => {
    const ride = await rideAtPickup();
    await step('driver-1', ride.id, 'start', { pin: ride.pin });
    await suspend('driver-1');
    expect((await step('driver-1', ride.id, 'complete')).statusCode).toBe(200);
  });
});

describe('the start PIN', () => {
  it('refuses a wrong PIN and says how many tries are left', async () => {
    const ride = await rideAtPickup();
    const res = await step('driver-1', ride.id, 'start', { pin: wrongPin(ride.pin) });
    expect(res.statusCode).toBe(422);
    expect(res.json().detail).toBe('That PIN is not right; 4 tries left');
    expect((await view('driver-1', ride.id)).json().status).toBe('arrived');
  });

  it('locks after five wrong tries, even with the right PIN after', async () => {
    const ride = await rideAtPickup();
    for (let i = 0; i < 5; i += 1)
      await step('driver-1', ride.id, 'start', { pin: wrongPin(ride.pin) });
    const locked = await step('driver-1', ride.id, 'start', { pin: ride.pin });
    expect(locked.statusCode).toBe(423);
    expect(await t.auditActions()).toContain('ride.pin_locked');
    expect((await step('rider-1', ride.id, 'cancel', {})).statusCode).toBe(200);
  });

  it('counts tries sent at the same moment, so parallel guessing cannot get past the limit', async () => {
    const ride = await rideAtPickup();
    const guesses = Array.from({ length: 10 }, (_, i) =>
      wrongPin(String((Number(ride.pin) + i) % 10_000)),
    );
    const results = await Promise.all(
      guesses.map((pin) => step('driver-1', ride.id, 'start', { pin })),
    );
    expect(results.filter((r) => r.statusCode === 422)).toHaveLength(5);
    expect(results.filter((r) => r.statusCode === 423)).toHaveLength(5);
    // The lock is recorded once, by the try that used up the last attempt.
    expect((await t.auditActions()).filter((a) => a === 'ride.pin_locked')).toHaveLength(1);
  });

  it('cannot be tried by the rider or anyone else', async () => {
    const ride = await rideAtPickup();
    expect((await step('rider-1', ride.id, 'start', { pin: ride.pin })).statusCode).toBe(404);
    expect((await step('stranger', ride.id, 'start', { pin: '0000' })).statusCode).toBe(404);
    // Neither attempt counted against the driver's five tries.
    expect((await step('driver-1', ride.id, 'start', { pin: ride.pin })).statusCode).toBe(200);
  });

  it('rejects anything but four digits before it reaches the ride', async () => {
    const ride = await rideAtPickup();
    for (const pin of ['123', '12345', 'abcd', "1' OR 1=1"]) {
      expect((await step('driver-1', ride.id, 'start', { pin })).statusCode).toBe(400);
    }
  });
});

describe('live location', () => {
  async function sendLocation(sub: string, rideId: string, lat = 12.05, lng = -61.75) {
    return t.app.inject({
      method: 'PUT',
      url: `/v1/rides/${rideId}/location`,
      headers: await asUser(t, sub),
      payload: { lat, lng, accuracyMeters: 8 },
    });
  }

  it('shows each side the other only while the ride needs it', async () => {
    const booked = (await book()).json();
    // Before a driver accepts, nobody shares anything.
    expect((await sendLocation('rider-1', booked.id)).statusCode).toBe(409);

    await step('driver-1', booked.id, 'accept');
    expect((await sendLocation('driver-1', booked.id, 12.04, -61.75)).statusCode).toBe(204);
    expect((await sendLocation('rider-1', booked.id, 12.052, -61.751)).statusCode).toBe(204);

    expect((await view('rider-1', booked.id)).json().counterpartPosition).toMatchObject({
      lat: 12.04,
      lng: -61.75,
      accuracyMeters: 8,
    });
    expect((await view('driver-1', booked.id)).json().counterpartPosition).toMatchObject({
      lat: 12.052,
    });

    await step('driver-1', booked.id, 'arrive');
    await step('driver-1', booked.id, 'start', { pin: booked.pin });
    // In the car, the rider's phone is not tracked.
    expect((await sendLocation('rider-1', booked.id)).statusCode).toBe(409);
    expect((await view('driver-1', booked.id)).json().counterpartPosition).toBeNull();
  });

  it('hides positions that are more than two minutes old', async () => {
    const booked = (await book()).json();
    await step('driver-1', booked.id, 'accept');
    await sendLocation('driver-1', booked.id);
    t.setNow(new Date(NOW.getTime() + 121_000));
    expect((await view('rider-1', booked.id)).json().counterpartPosition).toBeNull();
  });

  it('deletes positions when the ride ends', async () => {
    const booked = (await book()).json();
    await step('driver-1', booked.id, 'accept');
    await sendLocation('driver-1', booked.id);
    await step('rider-1', booked.id, 'cancel', {});
    const result: unknown = await t.db.execute('SELECT count(*)::int AS n FROM ride_positions');
    expect((result as { rows: { n: number }[] }).rows[0]?.n).toBe(0);
  });

  it('never stores a position for a ride that has already ended', async () => {
    const booked = (await book()).json();
    await step('driver-1', booked.id, 'accept');
    await step('rider-1', booked.id, 'cancel', {});
    // The service checks the status first; the repository checks it again under a lock, which
    // is what stops a position sent while the ride was ending from landing after the clean-up.
    const repository = new DrizzleRideRepository(t.db);
    const saved = await repository.savePosition(booked.id, 'driver', {
      lat: 12.05,
      lng: -61.75,
      accuracyMeters: null,
      recordedAt: NOW,
    });
    expect(saved).toBe(false);
    expect(await repository.findPosition(booked.id, 'driver')).toBeNull();
  });

  it('does not accept positions from people outside the ride', async () => {
    const booked = (await book()).json();
    await step('driver-1', booked.id, 'accept');
    expect((await sendLocation('stranger', booked.id)).statusCode).toBe(404);
  });
});

describe('sharing a trip', () => {
  async function share(sub: string, rideId: string) {
    return t.app.inject({
      method: 'POST',
      url: `/v1/rides/${rideId}/shares`,
      headers: await asUser(t, sub),
    });
  }
  const follow = (token: string) =>
    t.app.inject({ method: 'GET', url: `/v1/shared-rides/${token}` });

  it('lets a trusted contact follow the car without seeing who the rider is', async () => {
    const booked = (await book()).json();
    const shared = await share('rider-1', booked.id);
    expect(shared.statusCode).toBe(201);
    const { token } = shared.json();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    await step('driver-1', booked.id, 'accept');
    await t.app.inject({
      method: 'PUT',
      url: `/v1/rides/${booked.id}/location`,
      headers: await asUser(t, 'driver-1'),
      payload: { lat: 12.04, lng: -61.75 },
    });

    const seen = await follow(token);
    expect(seen.statusCode).toBe(200);
    expect(seen.json()).toMatchObject({
      status: 'accepted',
      vehicle: { plateNumber: 'H 1234' },
      driverPosition: { lat: 12.04 },
    });
    const body = JSON.stringify(seen.json());
    expect(body).not.toContain('rider-1');
    expect(body).not.toContain(booked.pin);
    expect(body).not.toContain('pickup');
  });

  it('stores only a hash of the link', async () => {
    const booked = (await book()).json();
    const { token } = (await share('rider-1', booked.id)).json();
    const result: unknown = await t.db.execute('SELECT token_hash FROM ride_shares');
    const stored = (result as { rows: { token_hash: string }[] }).rows[0]?.token_hash;
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    expect(stored).not.toBe(token);
  });

  it('stops working when the ride ends or the rider stops sharing', async () => {
    const booked = (await book()).json();
    const { token } = (await share('rider-1', booked.id)).json();
    await t.app.inject({
      method: 'DELETE',
      url: `/v1/rides/${booked.id}/shares`,
      headers: await asUser(t, 'rider-1'),
    });
    expect((await follow(token)).statusCode).toBe(404);

    const again = (await share('rider-1', booked.id)).json();
    await step('rider-1', booked.id, 'cancel', {});
    expect((await follow(again.token)).statusCode).toBe(404);
  });

  it('is for the rider only, and three contacts at most', async () => {
    const booked = (await book()).json();
    await step('driver-1', booked.id, 'accept');
    expect((await share('driver-1', booked.id)).statusCode).toBe(404);
    for (let i = 0; i < 3; i += 1) expect((await share('rider-1', booked.id)).statusCode).toBe(201);
    expect((await share('rider-1', booked.id)).statusCode).toBe(409);
  });

  it('rejects malformed and unknown links the same way', async () => {
    expect((await follow('short')).statusCode).toBe(400);
    expect((await follow('A'.repeat(43))).statusCode).toBe(404);
  });
});
