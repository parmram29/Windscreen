import 'server-only';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadBusNetwork, type BusNetwork, type GtfsFiles } from '@windscreen/domain';

/**
 * The bus network, read once per server process from the GTFS feed in data/gtfs. Set GTFS_DIR
 * when the app runs from somewhere other than apps/web.
 */
let cachedFiles: GtfsFiles | undefined;
let cached: BusNetwork | undefined;

/** Raw feed files, so client components can load the same network the server does. */
export function gtfsFiles(): GtfsFiles {
  if (cachedFiles === undefined) {
    // The feed is copied into server builds by outputFileTracingIncludes in next.config.ts.
    const dir =
      process.env.GTFS_DIR ??
      path.join(/* turbopackIgnore: true */ process.cwd(), '../../data/gtfs');
    const files: Record<string, string> = {};
    for (const name of readdirSync(dir)) {
      // Road shapes are large and only the map needs them; the app fetches them separately.
      if (name.endsWith('.txt') && name !== 'shapes.txt')
        files[name] = readFileSync(path.join(/* turbopackIgnore: true */ dir, name), 'utf8');
    }
    cachedFiles = files;
  }
  return cachedFiles;
}

export function busNetwork(): BusNetwork {
  cached ??= loadBusNetwork(gtfsFiles());
  return cached;
}
