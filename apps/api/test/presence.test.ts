import { xcd, type TaxiPricing, type TierRates } from '@windscreen/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './harness.ts';
import { approveDriver, asUser } from './flows.ts';

const rates: TierRates = {
  baseFare: xcd(10),
  perKm: xcd(2),
  perMinute: xcd(0.5),
  minimumFare: xcd(15),
  perHour: xcd(80),
};
const pricing: TaxiPricing = { tiers: { standard: rates, xl: rates, deluxe: rates }, petFee: null };

const stGeorges = { lat: 12.0526, lng: -61.7516 };
const grandAnse = { lat: 12.0219, lng: -61.7617 };

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp({ pricing });
  await approveDriver(t, 'driver-1');
});
afterEach(async () => {
  await t.close();
});

const report = async (sub: string, position: { lat: number; lng: number }) =>
  t.app.inject({
    method: 'PUT',
    url: '/v1/driver/presence',
    headers: await asUser(t, sub),
    payload: position,
  });

const nearby = (position = stGeorges, radius?: number) =>
  t.app.inject({
    method: 'GET',
    url: `/v1/drivers/nearby?lat=${String(position.lat)}&lng=${String(position.lng)}${radius === undefined ? '' : `&radiusMeters=${String(radius)}`}`,
  });

describe('driver presence', () => {
  it('shows an online driver to anyone, blurred and with no identity', async () => {
    expect((await report('driver-1', { lat: 12.052_634, lng: -61.751_777 })).statusCode).toBe(204);
    const res = await nearby();
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      drivers: { position: { lat: number; lng: number }; tier: string; minutesAway: number }[];
      byTier: Record<string, { count: number; minutesAway: number | null }>;
    }>();
    expect(body.drivers).toHaveLength(1);
    expect(body.drivers[0]?.position).toEqual({ lat: 12.053, lng: -61.752 });
    expect(Object.keys(body.drivers[0] ?? {}).sort()).toEqual(['minutesAway', 'position', 'tier']);
    expect(body.byTier['standard']?.count).toBe(1);
    expect(body.byTier['xl']).toEqual({ count: 0, minutesAway: null });
  });

  it('leaves out a driver beyond the radius', async () => {
    await report('driver-1', grandAnse);
    const res = await nearby(stGeorges, 1_000);
    expect(res.json<{ drivers: unknown[] }>().drivers).toHaveLength(0);
  });

  it('drops a driver who goes offline, or whose phone has gone quiet', async () => {
    await report('driver-1', stGeorges);
    t.setNow(new Date(t.now().getTime() + 60_000));
    expect((await nearby()).json<{ drivers: unknown[] }>().drivers).toHaveLength(0);

    await report('driver-1', stGeorges);
    expect((await nearby()).json<{ drivers: unknown[] }>().drivers).toHaveLength(1);
    const off = await t.app.inject({
      method: 'DELETE',
      url: '/v1/driver/presence',
      headers: await asUser(t, 'driver-1'),
    });
    expect(off.statusCode).toBe(204);
    expect((await nearby()).json<{ drivers: unknown[] }>().drivers).toHaveLength(0);
  });

  it('only lets an approved driver go online', async () => {
    expect((await report('rider-1', stGeorges)).statusCode).toBe(422);
    expect(
      (await t.app.inject({ method: 'PUT', url: '/v1/driver/presence', payload: stGeorges }))
        .statusCode,
    ).toBe(401);
  });

  it('refuses a position outside Grenada', async () => {
    expect((await report('driver-1', { lat: 40.7, lng: -74 })).statusCode).toBe(422);
  });

  it('reports whether you are shown as online', async () => {
    const mine = async () =>
      (
        await t.app.inject({
          method: 'GET',
          url: '/v1/driver/presence',
          headers: await asUser(t, 'driver-1'),
        })
      ).json<{ online: boolean }>().online;
    expect(await mine()).toBe(false);
    await report('driver-1', stGeorges);
    expect(await mine()).toBe(true);
  });

  it('stops listing a driver once they are on a ride', async () => {
    await report('driver-1', stGeorges);
    const booked = await t.app.inject({
      method: 'POST',
      url: '/v1/rides',
      headers: { ...(await asUser(t, 'rider-1')), 'idempotency-key': 'presence-test-key-0001' },
      payload: { pickup: stGeorges, dropoff: grandAnse, tier: 'standard' },
    });
    const id = booked.json<{ id: string }>().id;
    await t.app.inject({
      method: 'POST',
      url: `/v1/rides/${id}/accept`,
      headers: await asUser(t, 'driver-1'),
    });
    expect((await nearby()).json<{ drivers: unknown[] }>().drivers).toHaveLength(0);
  });
});

describe('taxi quotes', () => {
  const quote = (payload: object) =>
    t.app.inject({ method: 'POST', url: '/v1/taxi/quotes', payload });

  it('prices every tier for a trip, with no bus in the answer', async () => {
    const res = await quote({ pickup: stGeorges, dropoff: grandAnse });
    expect(res.statusCode).toBe(200);
    const { options } = res.json<{
      options: {
        tier: string;
        quote: { total: { cents: number } } | null;
        passengerSeats: number;
      }[];
    }>();
    expect(options.map((o) => o.tier)).toEqual(['standard', 'xl', 'deluxe']);
    expect(options.every((o) => (o.quote?.total.cents ?? 0) > 0)).toBe(true);
    expect(res.body).not.toContain('routeCode');
  });

  it('offers only cars with enough seats for the party', async () => {
    const res = await quote({
      pickup: stGeorges,
      dropoff: grandAnse,
      options: { passengers: 5 },
    });
    expect(res.json<{ options: { tier: string }[] }>().options.map((o) => o.tier)).toEqual(['xl']);
  });

  it('says a fare is not set instead of inventing one', async () => {
    const bare = await createTestApp();
    try {
      const res = await bare.app.inject({
        method: 'POST',
        url: '/v1/taxi/quotes',
        payload: { pickup: stGeorges, dropoff: grandAnse },
      });
      const { options } = res.json<{ options: { quote: unknown; notPriced: unknown }[] }>();
      expect(options.every((o) => o.quote === null && o.notPriced !== null)).toBe(true);
    } finally {
      await bare.close();
    }
  });
});

describe('the ride you are in', () => {
  const book = async (sub: string, key: string) =>
    t.app.inject({
      method: 'POST',
      url: '/v1/rides',
      headers: { ...(await asUser(t, sub)), 'idempotency-key': key },
      payload: { pickup: stGeorges, dropoff: grandAnse, tier: 'standard' },
    });
  const current = async (sub: string) =>
    (
      await t.app.inject({
        method: 'GET',
        url: '/v1/rides/current',
        headers: await asUser(t, sub),
      })
    ).json<{ ride: { id: string; status: string; yourRole: string } | null }>().ride;

  it('is null with no ride, and the rider and the driver each see their own side', async () => {
    expect(await current('rider-1')).toBeNull();
    const id = (await book('rider-1', 'current-test-key-0001')).json<{ id: string }>().id;
    expect(await current('rider-1')).toMatchObject({ id, status: 'requested', yourRole: 'rider' });
    expect(await current('rider-2')).toBeNull();
    await t.app.inject({
      method: 'POST',
      url: `/v1/rides/${id}/accept`,
      headers: await asUser(t, 'driver-1'),
    });
    expect(await current('driver-1')).toMatchObject({ id, status: 'accepted', yourRole: 'driver' });
  });

  it('withdraws a request nobody took in ten minutes, so the rider can book again', async () => {
    const id = (await book('rider-1', 'current-test-key-0002')).json<{ id: string }>().id;
    t.setNow(new Date(t.now().getTime() + 11 * 60_000));
    expect(await current('rider-1')).toBeNull();
    const again = await book('rider-1', 'current-test-key-0003');
    expect(again.statusCode).toBe(201);
    expect(again.json<{ id: string }>().id).not.toBe(id);
  });

  it('hides a stale request from drivers', async () => {
    await book('rider-1', 'current-test-key-0004');
    const list = async () =>
      (
        await t.app.inject({
          method: 'GET',
          url: '/v1/driver/ride-requests',
          headers: await asUser(t, 'driver-1'),
        })
      ).json<{ items: unknown[] }>().items;
    expect(await list()).toHaveLength(1);
    t.setNow(new Date(t.now().getTime() + 11 * 60_000));
    expect(await list()).toHaveLength(0);
  });
});
