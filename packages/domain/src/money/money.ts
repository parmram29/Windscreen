/**
 * Money is held as an integer number of cents so that sums and splits never pick up
 * floating-point drift. Grenada prices in Eastern Caribbean dollars (ISO 4217: XCD).
 */
export type Currency = 'XCD';

export interface Money {
  readonly cents: number;
  readonly currency: Currency;
}

export function fromCents(cents: number, currency: Currency = 'XCD'): Money {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`Money must be a whole number of cents, got ${String(cents)}`);
  }
  return Object.freeze({ cents, currency });
}

/** Builds an amount from a dollar figure such as 3.5, rounding to the nearest cent. */
export function xcd(dollars: number): Money {
  return fromCents(Math.round(dollars * 100));
}

export const ZERO: Money = fromCents(0);

export function add(...amounts: readonly Money[]): Money {
  return fromCents(amounts.reduce((sum, m) => sum + m.cents, 0));
}

/** Multiplies and rounds half away from zero to the nearest cent. */
export function multiply(amount: Money, factor: number): Money {
  if (!Number.isFinite(factor)) {
    throw new RangeError('Multiplier must be a finite number');
  }
  const raw = amount.cents * factor;
  return fromCents(Math.sign(raw) * Math.round(Math.abs(raw)));
}

export function max(a: Money, b: Money): Money {
  return a.cents >= b.cents ? a : b;
}

/**
 * Splits an amount into `parts` shares that always add back up to the exact total.
 * Leftover cents go to the first shares, one each, so no cent is lost or invented.
 */
export function split(amount: Money, parts: number): readonly Money[] {
  if (!Number.isInteger(parts) || parts < 1) {
    throw new RangeError('A fare can only be split into a whole number of shares, at least 1');
  }
  const base = Math.floor(amount.cents / parts);
  const remainder = amount.cents - base * parts;
  return Array.from({ length: parts }, (_, i) => fromCents(base + (i < remainder ? 1 : 0)));
}

export function format(amount: Money): string {
  const sign = amount.cents < 0 ? '-' : '';
  const abs = Math.abs(amount.cents);
  return `${sign}EC$${String(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}
