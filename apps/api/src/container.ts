import { resolve } from 'node:path';
import {
  PROPOSED_COMPLIANCE_POLICY,
  PROPOSED_TIER_POLICY,
  straightLineEstimator,
} from '@windscreen/domain';
import { sql } from 'drizzle-orm';
import { createRemoteJWKSet } from 'jose';
import pino from 'pino';
import { LOG_REDACTIONS, type AppDeps } from './app.ts';
import type { Env } from './config/env.ts';
import { loadTaxiPricing } from './config/pricing.ts';
import { connectPostgres, type DatabaseHandle } from './infra/db/database.ts';
import { readBusNetwork } from './infra/gtfs/read-feed.ts';
import { NominatimGeocoder } from './infra/places/nominatim-geocoder.ts';
import { readPlaceIndex } from './infra/places/read-search-index.ts';
import { DrizzlePresenceRepository } from './modules/presence/presence.repository.ts';
import { PresenceService } from './modules/presence/presence.service.ts';
import { PlaceService } from './modules/places/places.service.ts';
import { GoogleRoutesEstimator } from './infra/maps/google-routes-estimator.ts';
import { DatabaseAuditLog } from './modules/audit/audit.service.ts';
import { ComplianceService } from './modules/drivers/compliance.service.ts';
import { LocalDocumentStore } from './infra/storage/local-document-store.ts';
import { UnconfiguredDocumentStore, type DocumentStore } from './modules/drivers/document-store.ts';
import { DrizzleDriverDocumentRepository } from './modules/drivers/documents.repository.ts';
import { DocumentService } from './modules/drivers/documents.service.ts';
import { DrizzleDriverProfileRepository } from './modules/drivers/driver-profiles.repository.ts';
import { DrizzleDriverApplicationRepository } from './modules/drivers/drivers.repository.ts';
import { DriverService } from './modules/drivers/drivers.service.ts';
import { DrizzleRideRepository } from './modules/rides/rides.repository.ts';
import { RideService } from './modules/rides/rides.service.ts';
import { TripService } from './modules/trips/trips.service.ts';

export interface Container {
  readonly deps: AppDeps;
  readonly database: DatabaseHandle;
}

/**
 * Composition root: the one place that knows which concrete adapter backs each port. Everything
 * else receives its dependencies through constructors, which keeps modules testable in isolation.
 */
export async function createContainer(env: Env): Promise<Container> {
  const logger = pino({
    level: env.LOG_LEVEL,
    redact: { paths: LOG_REDACTIONS, censor: '[redacted]' },
  });

  const database = connectPostgres({ url: env.DATABASE_URL, tls: env.DATABASE_TLS });
  const audit = new DatabaseAuditLog(database.db);
  const network = await readBusNetwork(resolve(env.GTFS_DIR));
  const pricing = await loadTaxiPricing(env.TAXI_PRICING_FILE, env.NODE_ENV === 'production');
  const places = new PlaceService({
    index: await readPlaceIndex(resolve(env.PLACES_FILE)),
    geocoder:
      env.GEOCODER_URL === undefined
        ? undefined
        : new NominatimGeocoder({
            baseUrl: env.GEOCODER_URL,
            userAgent: 'Windscreen-API/0.1 (+https://github.com/parmram29/Windscreen)',
          }),
  });
  const now = (): Date => new Date();

  const estimator =
    env.GOOGLE_MAPS_API_KEY === undefined
      ? straightLineEstimator
      : new GoogleRoutesEstimator({ apiKey: env.GOOGLE_MAPS_API_KEY, logger });

  const trips = new TripService({
    network,
    pricing,
    estimator,
    // Open item: the public holiday calendar is not loaded yet (see README).
    publicHolidays: new Set<string>(),
    now,
  });
  const documentRepository = new DrizzleDriverDocumentRepository(database.db);
  const profiles = new DrizzleDriverProfileRepository(database.db);
  const drivers = new DriverService({
    repository: new DrizzleDriverApplicationRepository(database.db),
    documents: documentRepository,
    audit,
    tierPolicy: PROPOSED_TIER_POLICY,
    compliancePolicy: PROPOSED_COMPLIANCE_POLICY,
    now,
  });
  const compliance = new ComplianceService({
    profiles,
    documents: documentRepository,
    audit,
    policy: PROPOSED_COMPLIANCE_POLICY,
    now,
  });
  // Local disk for development; otherwise uploads answer 503 until a private bucket is wired in.
  const localStore =
    env.DOCUMENT_STORE === 'local' && env.LOCAL_STORAGE_SECRET !== undefined
      ? new LocalDocumentStore({
          dir: resolve(env.LOCAL_STORAGE_DIR),
          publicUrl: env.LOCAL_STORAGE_PUBLIC_URL,
          secret: env.LOCAL_STORAGE_SECRET,
        })
      : null;
  const store: DocumentStore = localStore ?? new UnconfiguredDocumentStore();
  const documents = new DocumentService({
    documents: documentRepository,
    store,
    compliance,
    audit,
    now,
  });
  const presence = new PresenceService({
    presence: new DrizzlePresenceRepository(database.db),
    profiles,
    now,
  });
  const rides = new RideService({
    rides: new DrizzleRideRepository(database.db),
    profiles,
    estimator,
    pricing,
    audit,
    now,
  });

  return {
    database,
    deps: {
      network,
      places,
      presence,
      trips,
      drivers,
      documents,
      compliance,
      rides,
      audit,
      ...(localStore === null ? {} : { localStore }),
      pingDatabase: async () => {
        await database.db.execute(sql`SELECT 1`);
      },
      auth: {
        getKey: createRemoteJWKSet(new URL(env.AUTH_JWKS_URL), {
          timeoutDuration: 3_000,
          cooldownDuration: 30_000,
        }),
        issuer: env.AUTH_ISSUER,
        audience: env.AUTH_AUDIENCE,
        audienceClaim: env.AUTH_AUDIENCE_CLAIM,
        rolesClaim: env.AUTH_ROLES_CLAIM,
      },
      http: {
        corsOrigins: env.CORS_ORIGINS,
        requestsPerMinute: env.RATE_LIMIT_PER_MINUTE,
        searchRequestsPerMinute: env.SEARCH_RATE_LIMIT_PER_MINUTE,
        placesRequestsPerMinute: env.PLACES_RATE_LIMIT_PER_MINUTE,
        nearbyRequestsPerMinute: env.NEARBY_RATE_LIMIT_PER_MINUTE,
        trustProxyHops: env.TRUST_PROXY_HOPS,
      },
      logger,
    },
  };
}
