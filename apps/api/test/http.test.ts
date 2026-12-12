import { xcd, type TierRates } from '@windscreen/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CORS_METHODS } from '../src/http/plugins/security.ts';
import { createTestApp, type TestApp } from './harness.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

describe('cross-cutting protections', () => {
  it('sends security headers and no-store by default', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/health/live' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows only listed browser origins', async () => {
    const allowed = await t.app.inject({
      method: 'GET',
      url: '/v1/bus/zones',
      headers: { origin: 'https://app.windscreen.test' },
    });
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.windscreen.test');

    const other = await t.app.inject({
      method: 'GET',
      url: '/v1/bus/zones',
      headers: { origin: 'https://evil.example' },
    });
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('lets a browser send every method and header the routes need', async () => {
    const preflight = await t.app.inject({
      method: 'OPTIONS',
      url: '/v1/rides',
      headers: {
        origin: 'https://app.windscreen.test',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type,idempotency-key',
      },
    });
    expect(preflight.statusCode).toBe(204);
    const allowedHeaders = String(preflight.headers['access-control-allow-headers']).toLowerCase();
    for (const header of ['authorization', 'content-type', 'idempotency-key']) {
      expect(allowedHeaders).toContain(header);
    }
    const allowedMethods = String(preflight.headers['access-control-allow-methods']);
    for (const method of ['PUT', 'DELETE']) expect(allowedMethods).toContain(method);

    // Any method a route is registered with must be allowed, or browsers cannot call it.
    const used = new Set(
      [...t.app.printRoutes({ commonPrefix: false }).matchAll(/\(([A-Z, ]+)\)/g)].flatMap((match) =>
        (match[1] ?? '').split(', '),
      ),
    );
    used.delete('HEAD');
    used.delete('OPTIONS');
    expect([...used].sort()).toEqual([...CORS_METHODS].sort());
  });

  it('answers unknown paths with a problem document', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({
      status: 404,
      title: 'Not found',
      requestId: expect.any(String),
    });
  });

  it('rejects malformed JSON and oversized bodies without leaking internals', async () => {
    const bad = await t.app.inject({
      method: 'POST',
      url: '/v1/trips/search',
      headers: { 'content-type': 'application/json' },
      payload: '{"origin":',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.body).not.toMatch(/at .*\.ts:\d+/);

    const big = await t.app.inject({
      method: 'POST',
      url: '/v1/trips/search',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ pad: 'x'.repeat(20_000) }),
    });
    expect(big.statusCode).toBe(413);
  });

  it('reports readiness from the database', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/health/ready' });
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('publishes an OpenAPI description', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/openapi.json' });
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json().paths as object)).toContain('/v1/trips/search');
  });
});

describe('bus network', () => {
  it('lists zones with sticker colours, cacheable', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/bus/zones' });
    expect(res.json().items).toHaveLength(12);
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
  });

  it('filters routes by zone and finds one by code', async () => {
    const zone9 = await t.app.inject({ method: 'GET', url: '/v1/bus/routes?zone=zone-9' });
    expect(zone9.json().items).toHaveLength(17);

    const route = await t.app.inject({ method: 'GET', url: '/v1/bus/routes/9SP' });
    expect(route.json()).toMatchObject({
      code: '9SP',
      adultFare: { cents: 550, formatted: 'EC$5.50' },
      hasRoadShape: true, // 9SP is one of the 30 routes drawn from OpenStreetMap (data/osm/IMPORT.md)
    });

    expect((await t.app.inject({ method: 'GET', url: '/v1/bus/routes/99Z' })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'GET', url: '/v1/bus/routes/%27or1=1' })).statusCode).toBe(
      400,
    );
  });
});

describe('trip search', () => {
  const search = (body: unknown) =>
    t.app.inject({ method: 'POST', url: '/v1/trips/search', payload: body as object });

  const stGeorges = { position: { lat: 12.0525, lng: -61.753 }, placeNames: ["St. George's"] };
  const calliste = { position: { lat: 12.005, lng: -61.775 }, placeNames: ['Calliste'] };

  it('returns buses and every taxi tier, unpriced while rates are unset', async () => {
    const res = await search({ origin: stGeorges, destination: calliste });
    expect(res.statusCode).toBe(200);
    const plan = res.json();
    expect(plan.bus[0]).toMatchObject({
      routeCode: '1C',
      zone: { stickerColour: 'Gold' },
      fare: { total: { formatted: 'EC$3.50' }, isEstimate: false },
    });
    expect(plan.taxi).toHaveLength(3);
    expect(plan.taxi[0]).toMatchObject({
      tier: 'standard',
      quote: null,
      estimateSource: 'straight-line',
    });
    expect(plan.taxi[0].notPriced.missing).toContain('tiers.standard.perKm');
  });

  it('adds the Sunday surcharge to bus fares', async () => {
    const res = await search({
      origin: stGeorges,
      destination: calliste,
      departAt: '2027-01-10T09:00:00-04:00',
    });
    expect(res.json().bus[0].fare.total.formatted).toBe('EC$4.50');
  });

  it('rejects places outside Grenada and unknown fields', async () => {
    const outside = await search({
      origin: { position: { lat: 40.7, lng: -74 } },
      destination: calliste,
    });
    expect(outside.statusCode).toBe(422);
    expect(outside.json().errors[0].path).toBe('origin');

    const extra = await search({ origin: stGeorges, destination: calliste, admin: true });
    expect(extra.statusCode).toBe(400);
  });

  it('refuses booking options that break the rules', async () => {
    const res = await search({
      origin: stGeorges,
      destination: calliste,
      options: { passengers: 2, splitBetween: 4 },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().errors).toEqual([{ path: 'splitBetween', message: expect.any(String) }]);
  });

  it('prices hourly hire once a rate is configured', async () => {
    await t.close();
    const rates: TierRates = {
      baseFare: null,
      perKm: null,
      perMinute: null,
      minimumFare: null,
      perHour: xcd(80),
    };
    t = await createTestApp({
      pricing: { tiers: { standard: rates, xl: rates, deluxe: rates }, petFee: null },
    });

    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/taxi/quotes/hourly',
      payload: { tier: 'standard', hours: 2, options: { passengers: 3, splitBetween: 3 } },
    });
    expect(res.json().quote).toMatchObject({
      total: { cents: 16_000 },
      commission: { cents: 0 },
      shares: [{ cents: 5_334 }, { cents: 5_333 }, { cents: 5_333 }],
    });
  });

  it('applies a tighter rate limit to search', async () => {
    await t.close();
    t = await createTestApp({ searchRequestsPerMinute: 2 });
    const statuses = [];
    for (let i = 0; i < 3; i += 1)
      statuses.push((await search({ origin: stGeorges, destination: calliste })).statusCode);
    expect(statuses).toEqual([200, 200, 429]);
  });
});
