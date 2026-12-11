import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBusNetwork, type BusNetwork, type GtfsFiles } from '../src/index.ts';

export const GTFS_DIR = join(import.meta.dirname, '..', '..', '..', 'data', 'gtfs');

export function readGtfsDir(dir: string = GTFS_DIR): Record<string, string> {
  return Object.fromEntries(
    readdirSync(dir)
      .filter((name) => name.endsWith('.txt'))
      .map((name) => [name, readFileSync(join(dir, name), 'utf8')]),
  );
}

export function realNetwork(): BusNetwork {
  return loadBusNetwork(readGtfsDir());
}

export function withFile(files: GtfsFiles, name: string, text: string): GtfsFiles {
  return { ...files, [name]: text };
}
