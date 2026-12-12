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

/** The feed as it was before the OpenStreetMap import: no road shapes, no place positions. */
export function realNetworkWithoutImport(): BusNetwork {
  const imported = new Set(['shapes.txt', 'windscreen_place_positions.txt']);
  return loadBusNetwork(
    Object.fromEntries(Object.entries(readGtfsDir()).filter(([name]) => !imported.has(name))),
  );
}

export function withFile(files: GtfsFiles, name: string, text: string): GtfsFiles {
  return { ...files, [name]: text };
}
