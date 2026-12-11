import { format, type Money } from '@windscreen/domain';
import { z } from 'zod';

/** How every amount leaves the API: exact cents for software, a formatted string for people. */
export const MoneyView = z.object({
  cents: z.number().int(),
  currency: z.literal('XCD'),
  formatted: z.string(),
});

export const toMoneyView = (money: Money): z.infer<typeof MoneyView> => ({
  cents: money.cents,
  currency: money.currency,
  formatted: format(money),
});
