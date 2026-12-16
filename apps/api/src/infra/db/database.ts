import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { schema } from './schema.ts';

/** Any Drizzle Postgres database over our schema: node-postgres in production, PGlite in tests. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DatabaseHandle {
  readonly db: Database;
  close(): Promise<void>;
}

export interface PostgresOptions {
  readonly url: string;
  /** Require TLS and verify the server certificate. */
  readonly tls: boolean;
}

export function connectPostgres(options: PostgresOptions): DatabaseHandle {
  const pool = new pg.Pool({
    connectionString: options.url,
    ssl: options.tls ? { rejectUnauthorized: true } : false,
    max: 10,
    idleTimeoutMillis: 30_000,
    // Bound every query so one slow statement cannot hold a connection for ever.
    statement_timeout: 5_000,
    connectionTimeoutMillis: 5_000,
  });
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}
