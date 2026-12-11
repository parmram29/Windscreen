export const TAXI_TIERS = ['standard', 'xl', 'deluxe'] as const;
export type TaxiTier = (typeof TAXI_TIERS)[number];

export interface TierProfile {
  readonly tier: TaxiTier;
  readonly label: string;
  /** Riders the tier always has room for, not counting the driver. */
  readonly passengerSeats: number;
}

export const TIER_PROFILES: Readonly<Record<TaxiTier, TierProfile>> = Object.freeze({
  standard: { tier: 'standard', label: 'Standard', passengerSeats: 4 },
  xl: { tier: 'xl', label: 'XL', passengerSeats: 6 },
  deluxe: { tier: 'deluxe', label: 'Deluxe', passengerSeats: 4 },
});

export function isTaxiTier(value: string): value is TaxiTier {
  return (TAXI_TIERS as readonly string[]).includes(value);
}
