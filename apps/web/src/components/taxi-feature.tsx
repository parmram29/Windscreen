'use client';

import { TAXI_TIERS, TIER_PROFILES } from '@windscreen/domain';
import Link from 'next/link';
import { useState } from 'react';

const MAX_RIDERS = Math.max(...TAXI_TIERS.map((t) => TIER_PROFILES[t].passengerSeats));

interface TaxiFeatureProps {
  readonly from: string | null;
  readonly to: string | null;
  /** Straight-line distance between the two places in km, when both are on the map. */
  readonly straightKm: number | null;
  /** The Bus tab with the same trip filled in. */
  readonly busHref: string;
}

/**
 * The taxi, front and centre. It sits above the bus rows in the same search, so a rider chooses
 * between them in one place. Nothing here is priced: the rates are not set, so the card says so
 * and shows only what is true now (the three taxi types and how many each seats).
 */
export function TaxiFeature({ from, to, straightKm, busHref }: TaxiFeatureProps) {
  const [riders, setRiders] = useState(1);
  const trip = to === null ? null : from === null ? `to ${to}` : `from ${from} to ${to}`;

  return (
    <section aria-labelledby="taxi-heading" className="mx-auto w-full max-w-6xl px-5 pb-10">
      <div className="grid gap-8 rounded-[4px] bg-ink p-6 text-salt sm:p-8 md:grid-cols-[1fr_1.15fr]">
        <div className="grid content-start gap-4">
          <div>
            <h2 id="taxi-heading" className="display text-3xl sm:text-4xl">
              Taxi
            </h2>
            <p className="mt-1 text-salt/85">
              {trip === null
                ? 'Door to door. The driver keeps the whole fare.'
                : `A taxi ${trip}. The driver keeps the whole fare.`}
            </p>
            {straightKm === null ? null : (
              <p className="mt-1 text-sm text-salt/75">
                About {straightKm.toFixed(straightKm < 10 ? 1 : 0)} km in a straight line. The road
                is longer.
              </p>
            )}
          </div>

          <div role="group" aria-labelledby="riders-label" className="flex items-center gap-4">
            <span id="riders-label" className="font-semibold">
              Riders
            </span>
            <div className="flex items-center rounded-[4px] bg-salt/10">
              <button
                type="button"
                aria-label="One fewer rider"
                disabled={riders <= 1}
                onClick={() => {
                  setRiders((n) => Math.max(1, n - 1));
                }}
                className="grid size-11 place-items-center rounded-[4px] text-2xl leading-none disabled:opacity-35"
              >
                <span aria-hidden>−</span>
              </button>
              <output aria-live="polite" className="code w-8 text-center text-xl">
                {riders}
              </output>
              <button
                type="button"
                aria-label="One more rider"
                disabled={riders >= MAX_RIDERS}
                onClick={() => {
                  setRiders((n) => Math.min(MAX_RIDERS, n + 1));
                }}
                className="grid size-11 place-items-center rounded-[4px] text-2xl leading-none disabled:opacity-35"
              >
                <span aria-hidden>+</span>
              </button>
            </div>
          </div>

          <p className="max-w-[44ch] text-sm text-salt/75">
            Before you book you will see the base fare, the charge per kilometre and the charge per
            minute. Booking opens once drivers have signed up and the rates are set.{' '}
            <Link href="/drivers" className="font-semibold text-salt underline underline-offset-4">
              Drive with Windscreen
            </Link>
          </p>
        </div>

        <ul aria-label="Taxi types" className="grid content-start">
          {TAXI_TIERS.map((tier) => {
            const profile = TIER_PROFILES[tier];
            const fits = profile.passengerSeats >= riders;
            return (
              <li
                key={tier}
                className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 border-t border-salt/20 py-3 first:border-t-0 first:pt-0"
              >
                <span className={`display text-2xl ${fits ? '' : 'opacity-45'}`}>
                  {profile.label}
                </span>
                <span className="text-right text-sm text-salt/75">Price not set yet</span>
                <span className={`text-sm ${fits ? 'text-salt/85' : 'text-salt/55'}`}>
                  Seats {String(profile.passengerSeats)}
                </span>
                <span className={`text-right text-sm font-semibold ${fits ? '' : 'text-salt/55'}`}>
                  {fits ? 'Fits your group' : `Too small for ${String(riders)}`}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-4 text-muted">
        Taking the bus instead?{' '}
        <Link href={busHref} className="font-semibold text-ink underline underline-offset-4">
          See the buses for this trip
        </Link>
      </p>
    </section>
  );
}
