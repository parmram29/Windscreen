import { describe, expect, it } from 'vitest';
import {
  add,
  distanceMeters,
  format,
  fromCents,
  isInServiceArea,
  multiply,
  nearestPointOnPolyline,
  split,
  xcd,
} from '../src/index.ts';

describe('money', () => {
  it('keeps amounts in whole cents', () => {
    expect(xcd(3.5)).toEqual({ cents: 350, currency: 'XCD' });
    expect(() => fromCents(1.5)).toThrow(RangeError);
  });

  it('adds without floating-point drift', () => {
    expect(add(xcd(0.1), xcd(0.2)).cents).toBe(30);
  });

  it('rounds products half away from zero', () => {
    expect(multiply(fromCents(5), 0.5).cents).toBe(3);
    expect(multiply(fromCents(-5), 0.5).cents).toBe(-3);
  });

  it('splits a fare into shares that add back up to the total', () => {
    const shares = split(fromCents(1000), 3);
    expect(shares.map((s) => s.cents)).toEqual([334, 333, 333]);
    expect(add(...shares).cents).toBe(1000);
    expect(() => split(fromCents(1000), 0)).toThrow(RangeError);
  });

  it('formats as Eastern Caribbean dollars', () => {
    expect(format(xcd(7.5))).toBe('EC$7.50');
    expect(format(fromCents(-5))).toBe('-EC$0.05');
  });
});

describe('geo', () => {
  const stGeorges = { lat: 12.0525, lng: -61.75306 };
  const grenville = { lat: 12.11917, lng: -61.62639 };

  it('measures great-circle distance', () => {
    // About 15.6 km as the crow flies between the two towns.
    expect(distanceMeters(stGeorges, grenville)).toBeGreaterThan(15_000);
    expect(distanceMeters(stGeorges, grenville)).toBeLessThan(16_500);
    expect(distanceMeters(stGeorges, stGeorges)).toBe(0);
  });

  it('accepts Grenada and Carriacou, rejects anywhere else', () => {
    expect(isInServiceArea(stGeorges)).toBe(true);
    expect(isInServiceArea({ lat: 12.48, lng: -61.45 })).toBe(true);
    expect(isInServiceArea({ lat: 40.71, lng: -74.0 })).toBe(false);
    expect(isInServiceArea({ lat: Number.NaN, lng: -61.7 })).toBe(false);
  });

  it('finds the closest point on a line and how far along it is', () => {
    const road = [
      { lat: 12.0, lng: -61.75 },
      { lat: 12.0, lng: -61.74 },
      { lat: 12.0, lng: -61.73 },
    ];
    const hit = nearestPointOnPolyline({ lat: 12.001, lng: -61.735 }, road);
    expect(hit?.point.lat).toBeCloseTo(12.0, 6);
    expect(hit?.point.lng).toBeCloseTo(-61.735, 6);
    expect(hit?.distanceMeters).toBeGreaterThan(100);
    expect(hit?.distanceMeters).toBeLessThan(120);
    expect(hit?.alongMeters).toBeCloseTo(distanceMeters(road[0]!, { lat: 12, lng: -61.735 }), 0);
    expect(nearestPointOnPolyline(stGeorges, [])).toBeNull();
  });
});
