/**
 * Checks the bus network feed and prints a summary. Run by CI on every change to data/gtfs.
 * Usage: tsx scripts/validate-gtfs.ts <feed directory>
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DomainError, loadBusNetwork } from '../src/index.ts';

const dir = resolve(process.argv[2] ?? 'data/gtfs');
const files = Object.fromEntries(
  readdirSync(dir)
    .filter((name) => name.endsWith('.txt'))
    .map((name) => [name, readFileSync(join(dir, name), 'utf8')]),
);

try {
  const network = loadBusNetwork(files);
  const withShapes = network.routes.filter((route) => route.shape !== null).length;
  console.log(
    `Feed ${network.feedVersion}: ${String(network.routes.length)} routes, ` +
      `${String(network.zones.size)} zones, ${String(network.terminals.length)} terminals, ` +
      `${String(withShapes)} with road shapes. Fares from ${network.faresEffectiveFrom}.`,
  );
} catch (error) {
  if (error instanceof DomainError) {
    console.error(error.message);
    for (const problem of (error.details?.['problems'] as string[] | undefined) ?? []) {
      console.error(`  - ${problem}`);
    }
    process.exit(1);
  }
  throw error;
}
