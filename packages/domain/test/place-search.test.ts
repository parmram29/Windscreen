import { describe, expect, it } from 'vitest';
import {
  buildPlaceIndex,
  nearestArea,
  nearestPlace,
  normaliseName,
  searchPlaces,
  type PlaceEntry,
} from '../src/geo/place-search.ts';

const e = (
  name: string,
  kind: PlaceEntry['kind'],
  lat: number,
  lng: number,
  area = '',
  category = '',
): PlaceEntry => ({ name, kind, lat, lng, area, category });

const index = buildPlaceIndex([
  e("St. George's", 'place', 12.0561, -61.7488),
  e('Grand Anse', 'place', 12.0211, -61.7518),
  e('Grand Anse Beach', 'poi', 12.0205, -61.7549, 'Grand Anse', 'Beach'),
  e('Grand Etang Lake', 'poi', 12.1, -61.69, 'Grand Etang', 'Lake'),
  e('Church Street', 'street', 12.0535, -61.7437, "St. George's"),
  e('Church Street', 'street', 12.1231, -61.6245, 'Grenville'),
  e('Lance aux Épines Road', 'street', 12.0, -61.76, 'Lance aux Epines'),
  e('Grenada Airport', 'poi', 12.0042, -61.7861, 'Point Salines', 'Airport'),
]);

describe('normaliseName', () => {
  it('drops accents, punctuation and case, and spells out Saint', () => {
    expect(normaliseName('Lance aux Épines')).toBe('lance aux epines');
    expect(normaliseName("St. George's")).toBe('saint george s');
  });
});

describe('searchPlaces', () => {
  it('matches the start of each word typed', () => {
    const names = searchPlaces(index, 'grand an').map((h) => h.name);
    expect(names[0]).toBe('Grand Anse');
    expect(names).toContain('Grand Anse Beach');
    expect(names).not.toContain('Grand Etang Lake');
  });

  it('finds a name typed without accents or the full spelling of Saint', () => {
    expect(searchPlaces(index, 'lance aux epines')[0]?.name).toBe('Lance aux Épines Road');
    expect(searchPlaces(index, 'saint george')[0]?.name).toBe("St. George's");
  });

  it('finds a word that is not the first in the name', () => {
    expect(searchPlaces(index, 'airport')[0]?.name).toBe('Grenada Airport');
  });

  it('lists a street name once per settlement and puts the nearer one first', () => {
    const hits = searchPlaces(index, 'church street', { near: { lat: 12.12, lng: -61.62 } });
    expect(hits.map((h) => h.area)).toEqual(['Grenville', "St. George's"]);
    expect(hits[0]?.distanceMeters).toBeLessThan(1000);
  });

  it('returns nothing for an empty or unmatched query', () => {
    expect(searchPlaces(index, '   ')).toEqual([]);
    expect(searchPlaces(index, 'zzzz')).toEqual([]);
  });

  it('honours the limit', () => {
    expect(searchPlaces(index, 'g', { limit: 2 })).toHaveLength(2);
  });
});

describe('nearestPlace and nearestArea', () => {
  it('names the street or landmark under a pin, never a settlement centre', () => {
    const hit = nearestPlace(index, { lat: 12.0536, lng: -61.7438 });
    expect(hit?.name).toBe('Church Street');
    expect(nearestPlace(index, { lat: 12.0561, lng: -61.7488 })).toBeNull();
  });

  it('is null in open country', () => {
    expect(nearestPlace(index, { lat: 12.3, lng: -61.5 })).toBeNull();
  });

  it('names the settlement a point is in', () => {
    expect(nearestArea(index, { lat: 12.0215, lng: -61.752 })).toBe('Grand Anse');
    expect(nearestArea(index, { lat: 12.5, lng: -61.4 })).toBe('');
  });
});
