import { resolve } from 'node:path';
import { PROPOSED_TIER_POLICY, straightLineEstimator } from '@windscreen/domain';
import { sql } from 'drizzle-orm';
import { createRemoteJWKSet } from 'jose';
import pino from 'pino';
import { LOG_REDACTIONS, type AppDeps } from './app.ts';
import type { Env } from './config/env.ts';
import { loadTaxiPricing } from './config/pricing.ts';
import { connectPostgres, type DatabaseHandle } from './infra/db/database.ts';
import { readBusNetwork } from './infra/gtfs/read-feed.ts';
import { GoogleRoutesEstimator } from './infra/maps/google-routes-estimator.ts';
import { DatabaseAuditLog } from './modules/audit/audit.service.ts';
import { DrizzleDriverApplicationRepository } from './modules/drivers/drivers.repository.ts';
import { DriverService } from './modules/drivers/drivers.service.ts';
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
  const pricing = await loadTaxiPricing(env.TAXI_PRICING_FILE);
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
  const drivers = new DriverService({
    repository: new DrizzleDriverApplicationRepository(database.db),
    audit,
    tierPolicy: PROPOSED_TIER_POLICY,
    now,
  });

  return {
    database,
    deps: {
      network,
      trips,
      drivers,
      audit,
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
        rolesClaim: env.AUTH_ROLES_CLAIM,
      },
      http: {
        corsOrigins: env.CORS_ORIGINS,
        requestsPerMinute: env.RATE_LIMIT_PER_MINUTE,
        searchRequestsPerMinute: env.SEARCH_RATE_LIMIT_PER_MINUTE,
        trustProxyHops: env.TRUST_PROXY_HOPS,
      },
      logger,
    },
  };
}
