import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBusNetwork, type BusNetwork, type GtfsFiles } from '@windscreen/domain';

/** The bus feed lives at the repository root, two levels above this app. */
const GTFS_DIR = join(process.cwd(), '..', '..', 'data', 'gtfs');

/** Raw GTFS file contents, so client components can load the same network the server does. */
export function readGtfsFiles(): GtfsFiles {
  return Object.fromEntries(
    readdirSync(GTFS_DIR)
      .filter((name) => name.endsWith('.txt'))
      .map((name) => [name, readFileSync(join(GTFS_DIR, name), 'utf8')]),
  );
}

export function loadNetwork(): BusNetwork {
  return loadBusNetwork(readGtfsFiles());
}
