import { describe, expect, it } from 'vitest';
import {
  findBusMatchesByPlaceNames,
  findBusTransfers,
  listBusPlaces,
  loadBusNetwork,
  positionOfPlace,
  terminalPlaceName,
} from '../src/index.ts';
import { readGtfsDir, realNetwork } from './fixtures.ts';

const network = realNetwork();

describe('listBusPlaces', () => {
  it('lists each place once, sorted, including terminal towns and Carriacou', () => {
    const places = listBusPlaces(network);
    expect(new Set(places).size).toBe(places.length);
    expect([...places].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(places);
    expect(places).toEqual(expect.arrayContaining(["St. George's", 'Grenville', 'Sauteurs']));
    expect(places).toContain('Carriacou');
  });
});

describe('findBusMatchesByPlaceNames', () => {
  it('finds the buses that name both places, cheapest first', () => {
    const matches = findBusMatchesByPlaceNames(network, "St. George's", 'Gouyave');
    expect(matches.map((m) => m.route.code)).toEqual(['5G', '5V', '5S']);
    expect(matches[0]?.zone.id).toBe('zone-5');
    expect(matches[0]?.confidence).toBe('by-place-name');
    expect(matches[0]?.board.placeName).toBe("St. George's");
  });

  it('accepts other spellings of a place', () => {
    const a = findBusMatchesByPlaceNames(network, 'GRENVILLE', 'LA DIGUE');
    const b = findBusMatchesByPlaceNames(network, 'Grenville', 'LaDigue');
    const c = findBusMatchesByPlaceNames(network, 'saint georges', 'gouyave');
    expect(a.length).toBeGreaterThan(0);
    expect(c.length).toBeGreaterThan(0);
    expect(a.map((m) => m.route.code)).toEqual(b.map((m) => m.route.code));
  });

  it('finds nothing when the places are the same or unknown', () => {
    expect(findBusMatchesByPlaceNames(network, 'Gouyave', 'Gouyave')).toEqual([]);
    expect(findBusMatchesByPlaceNames(network, 'Gouyave', 'Atlantis')).toEqual([]);
  });
});

describe('findBusTransfers', () => {
  it('changes at a terminal when no single bus serves both places', () => {
    expect(findBusMatchesByPlaceNames(network, 'Gouyave', 'Grenville')).toEqual([]);
    const transfers = findBusTransfers(network, 'Gouyave', 'Grenville');
    expect(transfers.map((t) => t.terminal.id)).toEqual(['T-STG', 'T-SAU']);
    for (const t of transfers) {
      expect(t.totalCents).toBe(t.first.route.adultFare.cents + t.second.route.adultFare.cents);
      expect(t.first.alight.placeName).toBe(terminalPlaceName(t.terminal));
      expect(t.second.board.placeName).toBe(terminalPlaceName(t.terminal));
    }
  });

  it('is empty when no terminal links the two places', () => {
    expect(findBusTransfers(network, 'Carriacou', 'Grenville')).toEqual([]);
  });

  it('never offers a transfer at the start or end itself', () => {
    for (const t of findBusTransfers(network, "St. George's", 'Sauteurs')) {
      expect(terminalPlaceName(t.terminal)).not.toBe("St. George's");
      expect(terminalPlaceName(t.terminal)).not.toBe('Sauteurs');
    }
  });
});

describe('place positions', () => {
  const files = Object.fromEntries(
    Object.entries(readGtfsDir()).filter(([name]) => name !== 'windscreen_place_positions.txt'),
  );
  const bare = loadBusNetwork(files);

  it('is empty until the OpenStreetMap import has run, and terminal towns still have a position', () => {
    expect(bare.placePositions.size).toBe(0);
    expect(positionOfPlace(bare, "St. George's")).toEqual(bare.terminals[0]?.position);
    expect(positionOfPlace(bare, 'Gouyave')).toBeNull();
  });

  it('reads imported positions by any spelling, and rejects ones outside Grenada', () => {
    const withPositions = loadBusNetwork({
      ...files,
      'windscreen_place_positions.txt':
        'place_name,place_lat,place_lon,osm_ref\nGouyave,12.16500,-61.72600,node/1\n',
    });
    expect(positionOfPlace(withPositions, 'GOUYAVE')).toEqual({ lat: 12.165, lng: -61.726 });
    expect(() =>
      loadBusNetwork({
        ...files,
        'windscreen_place_positions.txt': 'place_name,place_lat,place_lon\nParis,48.85,2.35\n',
      }),
    ).toThrow(/not valid/);
  });
});
