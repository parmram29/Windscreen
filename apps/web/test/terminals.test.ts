import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadBusNetwork } from '@windscreen/domain';
import { describe, expect, it } from 'vitest';
import { PARISHES } from '../src/lib/island-map.generated.ts';
import { straightLineKm, summariseTerminals, toMap } from '../src/lib/terminals.ts';

const dir = path.resolve(import.meta.dirname, '../../../data/gtfs');
const network = loadBusNetwork(
  Object.fromEntries(
    readdirSync(dir)
      .filter((n) => n.endsWith('.txt'))
      .map((n) => [n, readFileSync(path.join(dir, n), 'utf8')]),
  ),
);

describe('summariseTerminals', () => {
  const summary = summariseTerminals(network);
  const byId = (id: string) => summary.find((s) => s.terminal.id === id);

  it('says which zones leave each terminal, as in the data notes', () => {
    expect(byId('T-STG')?.zones.map((z) => z.id)).toEqual(
      expect.arrayContaining(['zone-1', 'zone-3', 'zone-4', 'zone-5', 'zone-7', 'zone-8']),
    );
    expect(byId('T-GRV')?.zones.length).toBeGreaterThan(0);
    expect(byId('T-SAU')?.zones.map((z) => z.id)).toContain('zone-5');
  });

  it('places the terminals on the map in the right order, south to north', () => {
    const ys = ['T-STG', 'T-GRV', 'T-SAU'].map((id) => byId(id)?.y ?? 0);
    expect(ys[0]).toBeGreaterThan(ys[1] ?? 0);
    expect(ys[1]).toBeGreaterThan(ys[2] ?? 0);
  });
});

describe('map geometry', () => {
  it('has the seven parish areas', () => {
    expect(PARISHES.map((p) => p.name)).toContain('Saint George');
    expect(PARISHES).toHaveLength(7);
  });

  it('keeps St. George’s inside the St. George parish box on the map', () => {
    const stg = toMap(12.0525, -61.7531);
    const parish = PARISHES.find((p) => p.name === 'Saint George');
    expect(Math.abs(stg.x - (parish?.cx ?? 0))).toBeLessThan(80);
  });

  it('measures the St. George’s to Grenville straight line at about 16 km', () => {
    const [stg, grv] = [network.terminals[0], network.terminals[1]];
    const km = straightLineKm(stg!, grv!);
    expect(km).toBeGreaterThan(14);
    expect(km).toBeLessThan(18);
  });
});
