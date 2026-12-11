import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  PROPOSED_TIER_POLICY,
  straightLineEstimator,
  UNSET_PRICING,
  type TaxiPricing,
} from '@windscreen/domain';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { buildApp } from '../src/app.ts';
import type { Database } from '../src/infra/db/database.ts';
import { migrate } from '../src/infra/db/migrator.ts';
import { schema } from '../src/infra/db/schema.ts';
import { readBusNetwork } from '../src/infra/gtfs/read-feed.ts';
import type { FastifyZodInstance } from '../src/http/types.ts';
import { DatabaseAuditLog } from '../src/modules/audit/audit.service.ts';
import { DrizzleDriverApplicationRepository } from '../src/modules/drivers/drivers.repository.ts';
import { DriverService } from '../src/modules/drivers/drivers.service.ts';
import { TripService } from '../src/modules/trips/trips.service.ts';

export const ISSUER = 'https://auth.test.windscreen.invalid';
export const AUDIENCE = 'windscreen-api';
export const GTFS_DIR = join(import.meta.dirname, '..', '..', '..', 'data', 'gtfs');
/** A fixed clock: Tuesday 5 January 2027, 10:00 in Grenada. */
export const NOW = new Date('2027-01-05T14:00:00Z');

/** An in-memory Postgres (PGlite) built from the real migrations. */
export async function createTestDatabase(): Promise<{ db: Database; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as Database;
  await migrate(db);
  return { db, close: () => client.close() };
}

export interface TestTokens {
  sign(
    claims: { sub: string; roles?: string[] },
    overrides?: Partial<TokenOverrides>,
  ): Promise<string>;
  readonly jwks: { keys: JWK[] };
}

interface TokenOverrides {
  issuer: string;
  audience: string;
  expiresIn: string;
}

export async function createTestTokens(): Promise<TestTokens> {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'ES256' };
  return {
    jwks: { keys: [jwk] },
    sign: (claims, overrides = {}) =>
      new SignJWT({ app_metadata: { roles: claims.roles ?? [] } })
        .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
        .setSubject(claims.sub)
        .setIssuer(overrides.issuer ?? ISSUER)
        .setAudience(overrides.audience ?? AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(overrides.expiresIn ?? '5m')
        .sign(privateKey),
  };
}

export interface TestApp {
  readonly app: FastifyZodInstance;
  readonly db: Database;
  readonly tokens: TestTokens;
  auditActions(): Promise<string[]>;
  close(): Promise<void>;
}

export async function createTestApp(
  options: { pricing?: TaxiPricing; searchRequestsPerMinute?: number } = {},
): Promise<TestApp> {
  const database = await createTestDatabase();
  const tokens = await createTestTokens();
  const audit = new DatabaseAuditLog(database.db);
  const network = await readBusNetwork(GTFS_DIR);
  const now = (): Date => NOW;

  const app = await buildApp({
    network,
    trips: new TripService({
      network,
      pricing: options.pricing ?? UNSET_PRICING,
      estimator: straightLineEstimator,
      publicHolidays: new Set(),
      now,
    }),
    drivers: new DriverService({
      repository: new DrizzleDriverApplicationRepository(database.db),
      audit,
      tierPolicy: PROPOSED_TIER_POLICY,
      now,
    }),
    audit,
    pingDatabase: async () => {
      await database.db.execute(sql`SELECT 1`);
    },
    auth: {
      getKey: createLocalJWKSet(tokens.jwks),
      issuer: ISSUER,
      audience: AUDIENCE,
      rolesClaim: 'app_metadata.roles',
    },
    http: {
      corsOrigins: ['https://app.windscreen.test'],
      requestsPerMinute: 1_000,
      searchRequestsPerMinute: options.searchRequestsPerMinute ?? 1_000,
      trustProxyHops: 0,
    },
  });

  return {
    app,
    db: database.db,
    tokens,
    auditActions: async () => {
      const result: unknown = await database.db.execute(
        sql`SELECT action FROM audit_events ORDER BY id`,
      );
      return (result as { rows: { action: string }[] }).rows.map((row) => row.action);
    },
    close: async () => {
      await app.close();
      await database.close();
    },
  };
}
