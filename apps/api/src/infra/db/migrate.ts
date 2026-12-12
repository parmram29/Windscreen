/**
 * Command-line entry for `npm run db:migrate`. Run once per deploy, before the new API starts,
 * with a database role that is allowed to change the schema (see SECURITY.md).
 */
import { connectPostgres } from './database.ts';
import { migrate } from './migrator.ts';

const url = process.env['DATABASE_URL'];
if (url === undefined) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const handle = connectPostgres({ url, tls: process.env['DATABASE_TLS'] !== 'false' });
try {
  const { applied } = await migrate(handle.db);
  console.log(applied.length === 0 ? 'Database is up to date' : `Applied: ${applied.join(', ')}`);
} finally {
  await handle.close();
}
