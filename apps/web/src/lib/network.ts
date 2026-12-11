import 'server-only';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadBusNetwork, type BusNetwork } from '@windscreen/domain';

/**
 * The bus network, read once per server process from the GTFS feed in data/gtfs. Set GTFS_DIR
 * when the app runs from somewhere other than apps/web.
 */
let cached: BusNetwork | undefined;

export function busNetwork(): BusNetwork {
  if (cached === undefined) {
    // The feed is copied into server builds by outputFileTracingIncludes in next.config.ts.
    const dir =
      process.env.GTFS_DIR ??
      path.join(/* turbopackIgnore: true */ process.cwd(), '../../data/gtfs');
    const files: Record<string, string> = {};
    for (const name of readdirSync(dir)) {
      if (name.endsWith('.txt'))
        files[name] = readFileSync(path.join(/* turbopackIgnore: true */ dir, name), 'utf8');
    }
    cached = loadBusNetwork(files);
  }
  return cached;
}
