/* eslint-disable security/detect-non-literal-fs-filename -- paths come from deploy configuration or the repo, never from a request. */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import type { Database } from './database.ts';

export const MIGRATIONS_DIR = join(import.meta.dirname, 'migrations');
const BREAKPOINT = '--> statement-breakpoint';
/** Arbitrary constant that identifies the migration lock among other advisory locks. */
const MIGRATION_LOCK_KEY = 47_303_001;

export interface MigrationReport {
  readonly applied: readonly string[];
}

/**
 * Applies pending SQL migrations in file-name order, each in its own transaction.
 *
 * A checksum of every applied file is recorded. If an applied file later changes, the run stops:
 * a migration that already ran must never be edited, only followed by a new one.
 */
export async function migrate(
  db: Database,
  dir: string = MIGRATIONS_DIR,
): Promise<MigrationReport> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

  const files = (await readdir(dir)).filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  const applied: string[] = [];

  for (const name of files) {
    const text = await readFile(join(dir, name), 'utf8');
    const checksum = createHash('sha256').update(text).digest('hex');

    const didApply = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${MIGRATION_LOCK_KEY})`);
      // Both drivers (node-postgres and PGlite) return `{ rows }`; Drizzle types it as unknown.
      const result: unknown = await tx.execute(
        sql`SELECT checksum FROM schema_migrations WHERE name = ${name}`,
      );
      const existing = result as { rows: { checksum: string }[] };
      const recorded = existing.rows[0]?.checksum;
      if (recorded !== undefined) {
        if (recorded !== checksum) {
          throw new Error(`Migration ${name} was edited after it ran; add a new migration instead`);
        }
        return false;
      }
      for (const statement of text.split(BREAKPOINT)) {
        if (statement.trim().length > 0) await tx.execute(sql.raw(statement));
      }
      await tx.execute(
        sql`INSERT INTO schema_migrations (name, checksum) VALUES (${name}, ${checksum})`,
      );
      return true;
    });
    if (didApply) applied.push(name);
  }
  return { applied };
}
