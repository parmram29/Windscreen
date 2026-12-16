/* eslint-disable security/detect-non-literal-fs-filename -- the path comes from deploy configuration, never from a request. */
import { readFile } from 'node:fs/promises';
import { buildPlaceIndex, PLACE_KINDS, type PlaceEntry, type PlaceIndex } from '@windscreen/domain';
import { z } from 'zod';

const Row = z.tuple([
  z.string().min(1),
  z.enum(PLACE_KINDS),
  z.string(),
  z.number().min(-90).max(90),
  z.number().min(-180).max(180),
  z.string(),
]);

const File = z.object({ entries: z.array(Row) });

/** Reads the file written by `npm run osm:search`. A missing or broken file stops start-up. */
export async function readPlaceIndex(path: string): Promise<PlaceIndex> {
  const { entries } = File.parse(JSON.parse(await readFile(path, 'utf8')));
  return buildPlaceIndex(
    entries.map(([name, kind, category, lat, lng, area]): PlaceEntry => ({
      name,
      kind,
      category,
      lat,
      lng,
      area,
    })),
  );
}
