/* eslint-disable security/detect-non-literal-fs-filename -- paths come from deploy configuration or the repo, never from a request. */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadBusNetwork, type BusNetwork } from '@windscreen/domain';

/** Reads every GTFS file in `dir` and builds the bus network. Runs once, at start-up. */
export async function readBusNetwork(dir: string): Promise<BusNetwork> {
  const names = (await readdir(dir)).filter((name) => name.endsWith('.txt'));
  const files = Object.fromEntries(
    await Promise.all(
      names.map(async (name) => [name, await readFile(join(dir, name), 'utf8')] as const),
    ),
  );
  return loadBusNetwork(files);
}
