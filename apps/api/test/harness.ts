import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  PROPOSED_COMPLIANCE_POLICY,
  PROPOSED_TIER_POLICY,
  straightLineEstimator,
  UNSET_PRICING,
  type TaxiPricing,
} from '@windscreen/domain';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { buildApp } from '../src/app.ts';
import type { LocalDocumentStore } from '../src/infra/storage/local-document-store.ts';
import type { Database } from '../src/infra/db/database.ts';
import { migrate } from '../src/infra/db/migrator.ts';
import { schema } from '../src/infra/db/schema.ts';
import { readBusNetwork } from '../src/infra/gtfs/read-feed.ts';
import { readPlaceIndex } from '../src/infra/places/read-search-index.ts';
import { DrizzlePresenceRepository } from '../src/modules/presence/presence.repository.ts';
import { PresenceService } from '../src/modules/presence/presence.service.ts';
import { PlaceService, type Geocoder } from '../src/modules/places/places.service.ts';
import type { FastifyZodInstance } from '../src/http/types.ts';
import { DatabaseAuditLog } from '../src/modules/audit/audit.service.ts';
import { ComplianceService } from '../src/modules/drivers/compliance.service.ts';
import type { DocumentStore, StoredObject } from '../src/modules/drivers/document-store.ts';
import { DrizzleDriverDocumentRepository } from '../src/modules/drivers/documents.repository.ts';
import { DocumentService } from '../src/modules/drivers/documents.service.ts';
import { DrizzleDriverProfileRepository } from '../src/modules/drivers/driver-profiles.repository.ts';
import { DrizzleDriverApplicationRepository } from '../src/modules/drivers/drivers.repository.ts';
import { DriverService } from '../src/modules/drivers/drivers.service.ts';
import { DrizzleRideRepository } from '../src/modules/rides/rides.repository.ts';
import { RideService } from '../src/modules/rides/rides.service.ts';
import { TripService } from '../src/modules/trips/trips.service.ts';

export const ISSUER = 'https://auth.test.windscreen.invalid';
export const AUDIENCE = 'windscreen-api';
export const GTFS_DIR = join(import.meta.dirname, '..', '..', '..', 'data', 'gtfs');
/** A fixed clock: Tuesday 5 January 2027, 10:00 in Grenada. */
export const PLACES_FILE = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'data',
  'osm',
  'search-index.json',
);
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
  /** A token with arbitrary claims and no `aud`, like an Amazon Cognito access token. */
  signRaw(
    claims: Record<string, unknown> & { sub: string },
    withAudience: boolean,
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
    signRaw: (claims, withAudience) => {
      const jwt = new SignJWT(claims)
        .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
        .setSubject(claims.sub)
        .setIssuer(ISSUER)
        .setIssuedAt()
        .setExpirationTime('5m');
      return (withAudience ? jwt.setAudience(AUDIENCE) : jwt).sign(privateKey);
    },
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

/**
 * Stands in for the private document bucket. `objects` is what has "arrived" at each key, so a
 * test can simulate an upload, or a different file arriving than the one declared.
 */
export class FakeDocumentStore implements DocumentStore {
  public readonly objects = new Map<string, StoredObject>();

  public createUploadUrl(input: { key: string; contentType: string; sha256: string }) {
    return Promise.resolve({
      url: `https://storage.test.windscreen.invalid/${input.key}?signature=test`,
      method: 'PUT' as const,
      headers: { 'content-type': input.contentType, 'x-checksum-sha256': input.sha256 },
      expiresAt: new Date(NOW.getTime() + 300_000),
    });
  }

  public inspect(key: string): Promise<StoredObject | null> {
    return Promise.resolve(this.objects.get(key) ?? null);
  }

  public createViewUrl(key: string) {
    return Promise.resolve({
      url: `https://storage.test.windscreen.invalid/${key}?view=test`,
      method: 'GET' as const,
      headers: {},
      expiresAt: new Date(NOW.getTime() + 60_000),
    });
  }
}

export interface TestApp {
  readonly app: FastifyZodInstance;
  readonly db: Database;
  readonly tokens: TestTokens;
  readonly store: FakeDocumentStore;
  readonly compliance: ComplianceService;
  /** Moves the test clock. */
  setNow(date: Date): void;
  /** The test clock's current time. */
  now(): Date;
  auditActions(): Promise<string[]>;
  close(): Promise<void>;
}

export async function createTestApp(
  options: {
    pricing?: TaxiPricing;
    searchRequestsPerMinute?: number;
    /** An address server standing in for the outside geocoder. */
    geocoder?: Geocoder;
    store?: DocumentStore;
    /** Use real signed links on local disk, and serve them, instead of the fake bucket. */
    localStore?: LocalDocumentStore;
  } = {},
): Promise<TestApp> {
  const database = await createTestDatabase();
  const tokens = await createTestTokens();
  const audit = new DatabaseAuditLog(database.db);
  const network = await readBusNetwork(GTFS_DIR);
  let clock = NOW;
  const now = (): Date => clock;
  const pricing = options.pricing ?? UNSET_PRICING;
  const store = new FakeDocumentStore();
  const documentRepository = new DrizzleDriverDocumentRepository(database.db);
  const profiles = new DrizzleDriverProfileRepository(database.db);
  const compliance = new ComplianceService({
    profiles,
    documents: documentRepository,
    audit,
    policy: PROPOSED_COMPLIANCE_POLICY,
    now,
  });

  const app = await buildApp({
    network,
    presence: new PresenceService({
      presence: new DrizzlePresenceRepository(database.db),
      profiles,
      now,
    }),
    places: new PlaceService({
      index: await readPlaceIndex(PLACES_FILE),
      geocoder: options.geocoder,
    }),
    trips: new TripService({
      network,
      pricing,
      estimator: straightLineEstimator,
      publicHolidays: new Set(),
      now,
    }),
    drivers: new DriverService({
      repository: new DrizzleDriverApplicationRepository(database.db),
      documents: documentRepository,
      audit,
      tierPolicy: PROPOSED_TIER_POLICY,
      compliancePolicy: PROPOSED_COMPLIANCE_POLICY,
      now,
    }),
    documents: new DocumentService({
      documents: documentRepository,
      store: options.localStore ?? options.store ?? store,
      compliance,
      audit,
      now,
    }),
    compliance,
    rides: new RideService({
      rides: new DrizzleRideRepository(database.db),
      profiles,
      estimator: straightLineEstimator,
      pricing,
      audit,
      now,
    }),
    audit,
    ...(options.localStore === undefined ? {} : { localStore: options.localStore }),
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
      placesRequestsPerMinute: 1_000,
      nearbyRequestsPerMinute: 1_000,
      trustProxyHops: 0,
    },
  });

  return {
    app,
    db: database.db,
    tokens,
    store,
    compliance,
    now: () => clock,
    setNow: (date: Date) => {
      clock = date;
    },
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
