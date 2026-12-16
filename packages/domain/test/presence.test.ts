import { describe, expect, it } from 'vitest';
import {
  blurPosition,
  estimatePickupMinutes,
  isPresenceFresh,
  nearbyDrivers,
  PRESENCE_POLICY,
  summariseByTier,
} from '../src/rides/presence.ts';

const rider = { lat: 12.05, lng: -61.75 };

describe('presence', () => {
  it('drops a driver whose phone has gone quiet', () => {
    const now = new Date('2027-01-05T14:00:00Z');
    expect(isPresenceFresh(new Date(now.getTime() - 44_000), now)).toBe(true);
    expect(isPresenceFresh(new Date(now.getTime() - 46_000), now)).toBe(false);
  });

  it('blurs a position to about 110 m, never the exact point', () => {
    const exact = { lat: 12.051234567, lng: -61.749876543 };
    const blurred = blurPosition(exact);
    expect(blurred).toEqual({ lat: 12.051, lng: -61.75 });
    expect(blurPosition(blurred)).toEqual(blurred);
  });

  it('estimates minutes with a stretch for winding roads, at least one', () => {
    expect(estimatePickupMinutes(0)).toBe(1);
    expect(estimatePickupMinutes(1000)).toBe(4);
    expect(estimatePickupMinutes(5000)).toBe(17);
  });

  it('lists the nearest drivers within range, blurred, nearest first', () => {
    const drivers = [
      { position: { lat: 12.06, lng: -61.75 }, tier: 'standard' as const },
      { position: { lat: 12.0512, lng: -61.7501 }, tier: 'xl' as const },
      { position: { lat: 12.3, lng: -61.5 }, tier: 'standard' as const },
    ];
    const near = nearbyDrivers(drivers, rider);
    expect(near).toHaveLength(2);
    expect(near[0]?.tier).toBe('xl');
    expect(near[0]?.position).toEqual({ lat: 12.051, lng: -61.75 });
    expect(near[0]?.minutesAway).toBeLessThanOrEqual(near[1]?.minutesAway ?? 0);
  });

  it('caps how many it returns', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      position: { lat: 12.05 + i * 0.0002, lng: -61.75 },
      tier: 'standard' as const,
    }));
    expect(nearbyDrivers(many, rider)).toHaveLength(PRESENCE_POLICY.maxNearby);
  });

  it('summarises by tier, with null when none is near', () => {
    const near = nearbyDrivers(
      [{ position: { lat: 12.0505, lng: -61.75 }, tier: 'standard' }],
      rider,
    );
    const summary = summariseByTier(near, ['standard', 'xl', 'deluxe']);
    expect(summary.standard.count).toBe(1);
    expect(summary.standard.minutesAway).toBeGreaterThan(0);
    expect(summary.xl).toEqual({ count: 0, minutesAway: null });
  });
});
