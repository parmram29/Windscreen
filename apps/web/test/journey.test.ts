import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadBusNetwork } from '@windscreen/domain';
import { describe, expect, it } from 'vitest';
import {
  fareDayFor,
  nextSunday,
  placeInfos,
  planJourney,
  resolvePlace,
  nearbyPlaces,
  suggestPlaces,
} from '../src/lib/journey.ts';

const dir = path.resolve(import.meta.dirname, '../../../data/gtfs');
const network = loadBusNetwork(
  Object.fromEntries(
    readdirSync(dir)
      .filter((n) => n.endsWith('.txt'))
      .map((n) => [n, readFileSync(path.join(dir, n), 'utf8')]),
  ),
);
const WEEKDAY = { date: '2027-01-05', isPublicHoliday: false };

describe('day modes', () => {
  it('finds the next Sunday without moving a Sunday', () => {
    expect(nextSunday('2026-12-11')).toBe('2026-12-13');
    expect(nextSunday('2026-12-13')).toBe('2026-12-13');
    expect(nextSunday('2026-12-31')).toBe('2027-01-03');
  });

  it('turns a mode into a fare day', () => {
    expect(fareDayFor('today', '2026-12-11')).toEqual({
      date: '2026-12-11',
      isPublicHoliday: false,
    });
    expect(fareDayFor('sunday', '2026-12-11')).toEqual({
      date: '2026-12-13',
      isPublicHoliday: false,
    });
    expect(fareDayFor('holiday', '2026-12-11').isPublicHoliday).toBe(true);
  });
});

describe('planJourney', () => {
  it('lists direct buses cheapest first, with the ride drawn board to alight', () => {
    const { direct, transfers } = planJourney(network, "St. George's", 'Gouyave', WEEKDAY);
    expect(transfers).toEqual([]);
    expect(direct.map((l) => l.route.code)).toEqual(['5G', '5V', '5S']);
    const first = direct[0]!;
    expect(first.stops.find((s) => s.isBoard)?.name).toBe("St. George's");
    expect(first.stops.find((s) => s.isAlight)?.name).toBe('Gouyave');
    expect(first.stops.findIndex((s) => s.isBoard)).toBeLessThan(
      first.stops.findIndex((s) => s.isAlight),
    );
  });

  it('draws the ride in the direction travelled', () => {
    const { direct } = planJourney(network, 'Gouyave', "St. George's", WEEKDAY);
    const leg = direct[0]!;
    expect(leg.stops.findIndex((s) => s.isBoard)).toBeLessThan(
      leg.stops.findIndex((s) => s.isAlight),
    );
  });

  it('adds the Sunday charge to each fare', () => {
    const weekday = planJourney(network, "St. George's", 'Gouyave', WEEKDAY).direct[0]!;
    const sunday = planJourney(
      network,
      "St. George's",
      'Gouyave',
      fareDayFor('sunday', '2027-01-05'),
    ).direct[0]!;
    expect(sunday.fare.total.cents - weekday.fare.total.cents).toBe(100);
  });

  it('offers a change at a terminal only when no bus is direct', () => {
    const { direct, transfers } = planJourney(network, 'Gouyave', 'Grenville', WEEKDAY);
    expect(direct).toEqual([]);
    expect(transfers.length).toBeGreaterThan(0);
    const t = transfers[0]!;
    expect(t.total.cents).toBe(t.first.fare.total.cents + t.second.fare.total.cents);
  });

  it('with only a destination, lists every bus that names it', () => {
    const { direct } = planJourney(network, null, 'Grand Anse', WEEKDAY);
    expect(direct.length).toBeGreaterThan(2);
    expect(direct.every((l) => l.board === null && l.stops.some((s) => s.isAlight))).toBe(true);
  });
});

describe('places', () => {
  const places = placeInfos(network);

  it('knows which zones serve each place and which are terminals', () => {
    const stg = places.find((p) => p.name === "St. George's");
    expect(stg?.isTerminal).toBe(true);
    expect(stg?.zones.length).toBeGreaterThan(4);
  });

  it('resolves spellings and suggests by prefix, word start, then substring', () => {
    expect(resolvePlace(places, 'saint georges')).toBe("St. George's");
    expect(resolvePlace(places, 'nowhere')).toBeNull();
    expect(suggestPlaces(places, 'gou')[0]?.name).toBe('Gouyave');
    expect(suggestPlaces(places, 'anse').map((p) => p.name)).toContain('Grand Anse');
    expect(suggestPlaces(places, '')[0]?.isTerminal).toBe(true);
  });
});

describe('nearbyPlaces', () => {
  const places = placeInfos(network);

  it('finds a place from a typing slip', () => {
    expect(nearbyPlaces(places, 'Gouyve')[0]?.name).toBe('Gouyave');
    expect(nearbyPlaces(places, 'Grenvile')[0]?.name).toBe('Grenville');
    expect(nearbyPlaces(places, 'Sauters')[0]?.name).toBe('Sauteurs');
  });

  it('offers nothing for very short or unrelated text', () => {
    expect(nearbyPlaces(places, 'zz')).toEqual([]);
    expect(nearbyPlaces(places, 'Atlantis')).toEqual([]);
  });
});
