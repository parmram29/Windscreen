import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NominatimGeocoder } from '../src/infra/places/nominatim-geocoder.ts';
import { createTestApp, type TestApp } from './harness.ts';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const get = (url: string) => t.app.inject({ method: 'GET', url });

describe('GET /v1/places/search', () => {
  it('needs no account and finds a named place by what has been typed so far', async () => {
    const res = await get('/v1/places/search?q=grand%20an');
    expect(res.statusCode).toBe(200);
    const names = res.json<{ items: { name: string }[] }>().items.map((i) => i.name);
    expect(names).toContain('Grand Anse');
  });

  it('finds a street and says which settlement it is in', async () => {
    const res = await get('/v1/places/search?q=church%20street&lat=12.05&lng=-61.75');
    const items = res.json<{ items: { name: string; kind: string; area: string }[] }>().items;
    expect(
      items.some((i) => i.name === 'Church Street' && i.kind === 'street' && i.area !== ''),
    ).toBe(true);
  });

  it('puts results near the rider first', async () => {
    const res = await get('/v1/places/search?q=church%20street&lat=12.05&lng=-61.75');
    const items = res.json<{ items: { distanceMeters: number | null }[] }>().items;
    expect(items[0]?.distanceMeters).not.toBeNull();
    // Nearness lifts a result; it does not sort strictly, so check the first one is local.
    expect(items[0]?.distanceMeters ?? Infinity).toBeLessThan(2_000);
  });

  it('rejects an empty or oversized query, and unknown parameters', async () => {
    expect((await get('/v1/places/search?q=')).statusCode).toBe(400);
    expect((await get(`/v1/places/search?q=${'a'.repeat(81)}`)).statusCode).toBe(400);
    expect((await get('/v1/places/search?q=a&sort=x')).statusCode).toBe(400);
  });
});

describe('GET /v1/places/reverse', () => {
  it('names a point on a street', async () => {
    const res = await get('/v1/places/reverse?lat=12.05135&lng=-61.75266');
    expect(res.statusCode).toBe(200);
    const body = res.json<{ label: string; inGrenada: boolean }>();
    expect(body.inGrenada).toBe(true);
    expect(body.label).toMatch(/Church Street|Fort George/);
  });

  it('says "Near …" or "Dropped pin" in open country, never an invented address', async () => {
    const body = (await get('/v1/places/reverse?lat=12.1&lng=-61.69')).json<{
      label: string;
      name: string | null;
    }>();
    expect(body.name).toBeNull();
    expect(body.label).toMatch(/^(Near .+|Dropped pin)$/);
  });

  it('flags a point outside Grenada', async () => {
    const body = (await get('/v1/places/reverse?lat=40.7&lng=-74')).json<{
      inGrenada: boolean;
    }>();
    expect(body.inGrenada).toBe(false);
  });
});

describe('an outside address server', () => {
  const answer = [
    {
      lat: '12.0561',
      lon: '-61.7488',
      name: 'Hillsborough Villa',
      display_name: 'Hillsborough Villa, Fort George, Grenada',
      type: 'house',
    },
    { lat: '51.5', lon: '-0.12', name: 'London Villa', display_name: 'London Villa, London' },
  ];

  it('adds results the local list lacks and drops any outside Grenada', async () => {
    const calls: string[] = [];
    const geocoder = new NominatimGeocoder({
      baseUrl: 'https://geocoder.test/',
      userAgent: 'test',
      fetch: (async (url: URL) => {
        calls.push(String(url));
        return new Response(JSON.stringify(answer), { status: 200 });
      }) as typeof fetch,
    });
    const app = await createTestApp({ geocoder });
    try {
      const res = await app.app.inject({
        method: 'GET',
        url: '/v1/places/search?q=hillsborough%20villa',
      });
      const names = res.json<{ items: { name: string }[] }>().items.map((i) => i.name);
      expect(names).toContain('Hillsborough Villa');
      expect(names).not.toContain('London Villa');
      expect(calls[0]).toContain('countrycodes=gd');
    } finally {
      await app.close();
    }
  });

  it('carries on from the local list when the server fails', async () => {
    const geocoder = new NominatimGeocoder({
      baseUrl: 'https://geocoder.test/',
      userAgent: 'test',
      fetch: async () => {
        throw new Error('down');
      },
    });
    const app = await createTestApp({ geocoder });
    try {
      const res = await app.app.inject({ method: 'GET', url: '/v1/places/search?q=grand%20anse' });
      expect(res.statusCode).toBe(200);
      expect(res.json<{ items: unknown[] }>().items.length).toBeGreaterThan(0);
    } finally {
      await app.close();
    }
  });
});
