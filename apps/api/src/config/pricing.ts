/* eslint-disable security/detect-non-literal-fs-filename -- paths come from deploy configuration or the repo, never from a request. */
import { readFile } from 'node:fs/promises';
import {
  fromCents,
  TAXI_TIERS,
  UNSET_PRICING,
  type Money,
  type TaxiPricing,
} from '@windscreen/domain';
import { z } from 'zod';

/**
 * Taxi rates live in a JSON file chosen at deploy time, in cents, so they can change without a
 * code release. Any rate may be null: that tier or extra stays unpriced until it is set.
 */
const cents = z.number().int().min(0).max(1_000_000).nullable();

const TierRatesSchema = z.strictObject({
  baseFare: cents,
  perKm: cents,
  perMinute: cents,
  minimumFare: cents,
  perHour: cents,
});

const PricingFileSchema = z.strictObject({
  /** Marks invented rates for local testing. Refused in production. */
  development: z.literal(true).optional(),
  currency: z.literal('XCD'),
  tiers: z.strictObject(
    Object.fromEntries(TAXI_TIERS.map((tier) => [tier, TierRatesSchema])) as Record<
      (typeof TAXI_TIERS)[number],
      typeof TierRatesSchema
    >,
  ),
  petFee: cents,
});

const toMoney = (value: number | null): Money | null => (value === null ? null : fromCents(value));

export async function loadTaxiPricing(
  path: string | undefined,
  production = false,
): Promise<TaxiPricing> {
  if (path === undefined) return UNSET_PRICING;
  const parsed = PricingFileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  if (parsed.development === true && production) {
    throw new Error('The pricing file holds development rates, which are not real fares');
  }
  const tiers = Object.fromEntries(
    TAXI_TIERS.map((tier) => {
      const r = parsed.tiers[tier];
      return [
        tier,
        {
          baseFare: toMoney(r.baseFare),
          perKm: toMoney(r.perKm),
          perMinute: toMoney(r.perMinute),
          minimumFare: toMoney(r.minimumFare),
          perHour: toMoney(r.perHour),
        },
      ];
    }),
  ) as TaxiPricing['tiers'];
  return { tiers, petFee: toMoney(parsed.petFee) };
}
