import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadEnv } from '../src/config/env.ts';
import { loadTaxiPricing } from '../src/config/pricing.ts';
import { migrate, MIGRATIONS_DIR } from '../src/infra/db/migrator.ts';
import { GoogleRoutesEstimator } from '../src/infra/maps/google-routes-estimator.ts';
import { createTestDatabase } from './harness.ts';

const silent = pino({ level: 'silent' });
const from = { lat: 12.0525, lng: -61.753 };
const to = { lat: 12.005, lng: -61.775 };

describe('migrations', () => {
  it('apply once and are skipped afterwards', async () => {
    const { db, close } = await createTestDatabase();
    expect(await migrate(db)).toEqual({ applied: [] });
    await close();
  });

  it('refuse to run when an applied migration has been edited', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'windscreen-migrations-'));
    try {
      await cp(MIGRATIONS_DIR, dir, { recursive: true });
      const { db, close } = await createTestDatabase();
      await writeFile(join(dir, '0001_init.sql'), '-- edited\nSELECT 1;');
      await expect(migrate(db, dir)).rejects.toThrow(/was edited/);
      await close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('keep the audit trail append-only', async () => {
    const { db, close } = await createTestDatabase();
    await db.execute(
      sql`INSERT INTO audit_events (action, target_type, outcome) VALUES ('test', 'thing', 'success')`,
    );
    await expect(db.execute(sql`UPDATE audit_events SET action = 'changed'`)).rejects.toThrow();
    await expect(db.execute(sql`DELETE FROM audit_events`)).rejects.toThrow();
    await close();
  });
});

describe('configuration', () => {
  const valid = {
    DATABASE_URL: 'postgres://app:secret-password@db.internal:5432/windscreen',
    AUTH_ISSUER: 'https://auth.example.com',
    AUTH_AUDIENCE: 'windscreen-api',
    AUTH_JWKS_URL: 'https://auth.example.com/.well-known/jwks.json',
  };

  it('fills safe defaults', () => {
    expect(loadEnv(valid)).toMatchObject({ PORT: 8080, DATABASE_TLS: true, CORS_ORIGINS: [] });
  });

  it('names a bad variable without echoing its value', () => {
    try {
      loadEnv({ ...valid, DATABASE_URL: 'mysql://root:hunter2@x/y' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).toContain('DATABASE_URL');
      expect((error as Error).message).not.toContain('hunter2');
    }
  });

  it('requires database TLS and an https key set in production', () => {
    expect(() => loadEnv({ ...valid, NODE_ENV: 'production', DATABASE_TLS: 'false' })).toThrow(
      /TLS/,
    );
    const http = { ...valid, AUTH_JWKS_URL: 'http://127.0.0.1:9000/jwks.json' };
    expect(() => loadEnv({ ...http, NODE_ENV: 'production' })).toThrow(/https/);
    // Plain http is for the local dev provider only (ADR 0011).
    expect(loadEnv({ ...http, NODE_ENV: 'development' }).AUTH_JWKS_URL).toBe(http.AUTH_JWKS_URL);
  });

  it('reads the audience from aud unless told to use client_id', () => {
    expect(loadEnv(valid).AUTH_AUDIENCE_CLAIM).toBe('aud');
    expect(loadEnv({ ...valid, AUTH_AUDIENCE_CLAIM: 'client_id' }).AUTH_AUDIENCE_CLAIM).toBe(
      'client_id',
    );
    expect(() => loadEnv({ ...valid, AUTH_AUDIENCE_CLAIM: 'sub' })).toThrow(ConfigError);
  });

  it('reads taxi rates in cents, leaving unset ones null', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'windscreen-pricing-'));
    const file = join(dir, 'pricing.json');
    const unset = {
      baseFare: null,
      perKm: null,
      perMinute: null,
      minimumFare: null,
      perHour: null,
    };
    await writeFile(
      file,
      JSON.stringify({
        currency: 'XCD',
        tiers: { standard: { ...unset, perKm: 250 }, xl: unset, deluxe: unset },
        petFee: null,
      }),
    );
    const pricing = await loadTaxiPricing(file);
    expect(pricing.tiers.standard.perKm?.cents).toBe(250);
    expect(pricing.tiers.xl.perKm).toBeNull();

    await writeFile(file, JSON.stringify({ currency: 'USD' }));
    await expect(loadTaxiPricing(file)).rejects.toThrow();
    await rm(dir, { recursive: true, force: true });
  });
});

describe('GoogleRoutesEstimator', () => {
  it('sends the key in a header, asks for two fields, and reads the route', async () => {
    let seen: RequestInit | undefined;
    let seenUrl = '';
    const estimator = new GoogleRoutesEstimator({
      apiKey: 'test-key-0123456789abcdef',
      logger: silent,
      fetch: (url, init) => {
        seenUrl = url instanceof Request ? url.url : url.toString();
        seen = init;
        return Promise.resolve(
          Response.json({ routes: [{ distanceMeters: 7_412, duration: '903s' }] }),
        );
      },
    });
    expect(await estimator.estimate(from, to)).toEqual({
      distanceMeters: 7_412,
      durationSeconds: 903,
      source: 'road-routing',
    });
    expect(seenUrl).not.toContain('test-key');
    expect(new Headers(seen?.headers).get('x-goog-api-key')).toBe('test-key-0123456789abcdef');
    expect(new Headers(seen?.headers).get('x-goog-fieldmask')).toBe(
      'routes.distanceMeters,routes.duration',
    );
  });

  it.each([
    ['an error status', () => Promise.resolve(new Response('quota', { status: 429 }))],
    ['an empty answer', () => Promise.resolve(Response.json({}))],
    ['a network failure', () => Promise.reject(new Error('offline'))],
  ])('falls back to a labelled straight-line estimate on %s', async (_label, fetch) => {
    const estimator = new GoogleRoutesEstimator({ apiKey: 'k'.repeat(24), logger: silent, fetch });
    expect((await estimator.estimate(from, to)).source).toBe('straight-line');
  });
});
