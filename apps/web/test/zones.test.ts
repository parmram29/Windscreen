import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadBusNetwork } from '@windscreen/domain';
import { describe, expect, it } from 'vitest';
import { summariseZones } from '../src/lib/zones.ts';

const dir = path.resolve(import.meta.dirname, '../../../data/gtfs');
const network = loadBusNetwork(
  Object.fromEntries(
    readdirSync(dir)
      .filter((n) => n.endsWith('.txt'))
      .map((n) => [n, readFileSync(path.join(dir, n), 'utf8')]),
  ),
);

describe('summariseZones', () => {
  const zones = summariseZones(network);

  it('covers all 12 zones and all 49 routes, mainland first', () => {
    expect(zones).toHaveLength(12);
    expect(zones.reduce((n, z) => n + z.routes.length, 0)).toBe(49);
    expect(zones[0]?.zone.id).toBe('zone-1');
  });

  it('lists the places a zone serves without the terminal towns', () => {
    const five = zones.find((z) => z.zone.id === 'zone-5');
    expect(five?.places).toContain('Gouyave');
    expect(five?.places).not.toContain("St. George's");
  });
});
