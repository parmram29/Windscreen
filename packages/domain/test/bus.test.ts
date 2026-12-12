import { describe, expect, it } from 'vitest';
import {
  busFare,
  DomainError,
  findBusMatches,
  grenadaDate,
  loadBusNetwork,
  normalisePlaceName,
  samePlace,
  type BusNetwork,
} from '../src/index.ts';
import { parseCsv } from '../src/bus/csv.ts';
import { readGtfsDir, realNetwork, realNetworkWithoutImport, withFile } from './fixtures.ts';

describe('parseCsv', () => {
  it('reads quoted fields, escaped quotes, CRLF and a byte-order mark', () => {
    const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n');
    expect(rows).toEqual([{ a: 'x, y', b: 'say "hi"' }]);
  });

  it('rejects rows with the wrong number of fields', () => {
    expect(() => parseCsv('a,b\n1\n')).toThrow(/Row 2/);
  });

  it('rejects an unterminated quote', () => {
    expect(() => parseCsv('a\n"oops\n')).toThrow(/quoted field/);
  });
});

describe('loadBusNetwork', () => {
  it('loads the published feed: 49 routes in 12 zones from 3 terminals', () => {
    const network = realNetwork();
    expect(network.routes).toHaveLength(49);
    expect(network.zones.size).toBe(12);
    expect(network.terminals.map((t) => t.id)).toEqual(['T-STG', 'T-GRV', 'T-SAU']);
    expect(network.faresEffectiveFrom).toBe('2027-01-01');

    const route = network.routes.find((r) => r.code === '2EM');
    expect(route?.adultFare.cents).toBe(750);
    expect(network.zones.get('zone-2')).toMatchObject({
      stickerColour: 'Orange',
      colourHex: '#F28C28',
    });
  });

  it('reports every broken reference at once', () => {
    const files = withFile(
      withFile(readGtfsDir(), 'fare_rules.txt', 'fare_id,route_id\n'),
      'stops.txt',
      'stop_id,stop_name,stop_desc,stop_lat,stop_lon,location_type\nX,Nowhere,,40.7,-74.0,1\n',
    );
    const withoutAgency = Object.fromEntries(
      Object.entries(files).filter(([name]) => name !== 'agency.txt'),
    );

    try {
      loadBusNetwork(withoutAgency);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      const problems = (error as DomainError).details?.['problems'] as string[];
      expect(problems).toContain('agency.txt is missing');
      expect(problems).toContain('route R1C has no fare');
      expect(problems.some((p) => p.includes('outside Grenada'))).toBe(true);
    }
  });

  it('attaches road shapes when shapes.txt is present', () => {
    const shapes =
      'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nR1C,12.04,-61.75,2\nR1C,12.05,-61.75,1\n';
    const network = loadBusNetwork(withFile(readGtfsDir(), 'shapes.txt', shapes));
    const route = network.routes.find((r) => r.id === 'R1C');
    expect(route?.shape).toEqual([
      { lat: 12.05, lng: -61.75 },
      { lat: 12.04, lng: -61.75 },
    ]);
  });
});

describe('place names', () => {
  it.each([
    ["St. George's", 'Saint Georges'],
    ['Mt. Moritz', 'Mount Moritz'],
    ['LaDigue', 'La Digue'],
    ['Lance aux Épines', 'lance aux epines'],
  ])('treats "%s" and "%s" as the same place', (a, b) => {
    expect(samePlace(a, b)).toBe(true);
  });

  it('does not split words that merely start with "la"', () => {
    expect(normalisePlaceName('Lagoon Road')).toBe('lagoon road');
  });
});

describe('busFare', () => {
  const network = realNetwork();
  const route = network.routes.find((r) => r.code === '1C')!;

  it('charges the adult fare on a weekday', () => {
    const fare = busFare(network, route, { date: '2027-01-05', isPublicHoliday: false });
    expect(fare).toMatchObject({
      total: { cents: 350 },
      surcharge: { cents: 0 },
      isEstimate: false,
    });
  });

  it('adds EC$1.00 on Sundays and public holidays', () => {
    expect(
      busFare(network, route, { date: '2027-01-03', isPublicHoliday: false }).total.cents,
    ).toBe(450);
    expect(busFare(network, route, { date: '2027-02-08', isPublicHoliday: true }).total.cents).toBe(
      450,
    );
  });

  it('marks fares before the effective date as estimates', () => {
    expect(busFare(network, route, { date: '2026-12-11', isPublicHoliday: false }).isEstimate).toBe(
      true,
    );
  });

  it('uses the calendar date in Grenada, not UTC', () => {
    // 02:00 UTC on 4 January is still 3 January (a Sunday) in Grenada.
    expect(grenadaDate(new Date('2027-01-04T02:00:00Z'))).toBe('2027-01-03');
  });
});

describe('findBusMatches', () => {
  it('matches by place name when a route has no shape yet', () => {
    const network = realNetworkWithoutImport();
    const matches = findBusMatches(
      network,
      { position: { lat: 12.0525, lng: -61.753 }, placeNames: ["St. George's"] },
      { position: { lat: 12.0, lng: -61.76 }, placeNames: ['Calliste'] },
    );
    expect(matches.map((m) => m.route.code)).toEqual(['1C', '1GA']);
    expect(matches[0]).toMatchObject({
      confidence: 'by-place-name',
      board: { placeName: "St. George's" },
      alight: { placeName: 'Calliste' },
    });
  });

  it('returns nothing when no route serves both ends', () => {
    const matches = findBusMatches(
      realNetworkWithoutImport(),
      { position: { lat: 12.0, lng: -61.76 }, placeNames: ['Calliste'] },
      { position: { lat: 12.2, lng: -61.6 }, placeNames: ['Bathway'] },
    );
    expect(matches).toEqual([]);
  });

  describe('with a road shape', () => {
    const base = realNetwork();
    const route = {
      ...base.routes[0]!,
      shape: [
        { lat: 12.0, lng: -61.8 },
        { lat: 12.0, lng: -61.75 },
        { lat: 12.0, lng: -61.7 },
      ],
    };
    const network: BusNetwork = { ...base, routes: [route] };
    const at = (lat: number, lng: number) => ({ position: { lat, lng }, placeNames: [] });

    it('is on-route when both ends are within a short walk', () => {
      const [match] = findBusMatches(network, at(12.002, -61.79), at(12.002, -61.71));
      expect(match?.confidence).toBe('on-route');
      expect(match?.board.walkMeters).toBeGreaterThan(200);
      expect(match?.board.walkMeters).toBeLessThan(250);
    });

    it('is off-route when one end is inside the zone allowance only', () => {
      // About 1 km from the road: further than the 600 m walk, inside the 1.5 km reach.
      const [match] = findBusMatches(network, at(12.009, -61.79), at(12.002, -61.71));
      expect(match?.confidence).toBe('off-route');
    });

    it('ignores the route when an end is beyond the allowance', () => {
      expect(findBusMatches(network, at(12.02, -61.79), at(12.002, -61.71))).toEqual([]);
    });

    it('suggests walking instead of a very short ride', () => {
      expect(findBusMatches(network, at(12.001, -61.75), at(12.001, -61.749))).toEqual([]);
    });
  });
});
