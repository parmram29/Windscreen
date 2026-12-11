/**
 * Process entry point: read configuration, build the app, listen, and shut down cleanly.
 * Run with `node src/server.ts` (Node 22.18+ runs TypeScript directly; see docs/adr/0002).
 */
import { buildApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import { createContainer } from './container.ts';

const env = loadEnv();
const { deps, database } = await createContainer(env);
const app = await buildApp(deps);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'shutting down');
  // Stop taking requests, let in-flight ones finish, then release the database.
  await app.close();
  await database.close();
  process.exit(0);
}

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ host: env.HOST, port: env.PORT });
