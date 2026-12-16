import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadBusNetwork } from '@windscreen/domain';
import { describe, expect, it } from 'vitest';
import { placeNames, searchBuses, zoneLabel, zonesInOrder } from '../src/lib/bus-search.ts';

const dir = path.resolve(import.meta.dirname, '../../../data/gtfs');
const files = Object.fromEntries(
  readdirSync(dir)
    .filter((name) => name.endsWith('.txt'))
    .map((name) => [name, readFileSync(path.join(dir, name), 'utf8')]),
);
const network = loadBusNetwork(files);

const WEEKDAY = { date: '2027-01-05', isPublicHoliday: false };
const SUNDAY = { date: '2027-01-03', isPublicHoliday: false };

describe('searchBuses', () => {
  it('finds every route that names the destination, cheapest first', () => {
    const { results } = searchBuses(network, { to: 'Grand Anse' }, WEEKDAY);
    expect(results.length).toBeGreaterThan(1);
    for (const result of results) {
      expect(result.route.places.some((p) => p.name === 'Grand Anse')).toBe(true);
    }
    const cents = results.map((r) => r.fareCents);
    expect(cents).toEqual([...cents].sort((a, b) => a - b));
  });

  it('matches spellings riders use', () => {
    const exact = searchBuses(network, { to: "St. George's" }, WEEKDAY).results.length;
    expect(searchBuses(network, { to: 'saint georges' }, WEEKDAY).results).toHaveLength(exact);
  });

  it('keeps only routes that name both places when a start is given', () => {
    const { results } = searchBuses(network, { to: 'Grand Anse', from: 'Calliste' }, WEEKDAY);
    expect(results.map((r) => r.route.code)).toContain('1C');
    for (const result of results) {
      expect(result.route.places.some((p) => p.name === 'Calliste')).toBe(true);
    }
  });

  it('adds the Sunday charge and says so', () => {
    const weekday = searchBuses(network, { to: 'Calliste' }, WEEKDAY).results[0];
    const sunday = searchBuses(network, { to: 'Calliste' }, SUNDAY).results[0];
    expect(sunday?.fareCents).toBe((weekday?.fareCents ?? 0) + 100);
    expect(sunday?.hasSurcharge).toBe(true);
    expect(weekday?.hasSurcharge).toBe(false);
  });

  it('marks fares before the 2027 schedule as estimates', () => {
    const [result] = searchBuses(
      network,
      { to: 'Calliste' },
      { date: '2026-12-11', isPublicHoliday: false },
    ).results;
    expect(result?.isEstimate).toBe(true);
  });

  it('names the terminal a route leaves from', () => {
    const [result] = searchBuses(network, { to: 'Calliste' }, WEEKDAY).results;
    expect(result?.terminalName).toBe("St. George's Bus Terminal");
  });

  it('suggests close place names when nothing matches', () => {
    const search = searchBuses(network, { to: 'Grenv' }, WEEKDAY);
    expect(search.results).toHaveLength(0);
    expect(search.suggestions).toContain('Grenville');
  });

  it('suggests nothing for a single letter', () => {
    expect(searchBuses(network, { to: 'q' }, WEEKDAY).suggestions).toEqual([]);
  });
});

describe('place and zone lists', () => {
  it('lists each place once', () => {
    const names = placeNames(network);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('Grenville');
  });

  it('orders zones 1 to 9, then Carriacou', () => {
    const ids = zonesInOrder(network).map((z) => z.id);
    expect(ids.slice(0, 9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `zone-${String(n)}`));
    expect(ids.slice(9)).toEqual(['zone-C10', 'zone-C11', 'zone-C12']);
  });

  it('drops the colour from a zone name', () => {
    const zone = network.zones.get('zone-1');
    expect(zone && zoneLabel(zone)).toBe('Zone 1');
  });
});
