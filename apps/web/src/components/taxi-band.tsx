import { TAXI_TIERS, TIER_PROFILES } from '@windscreen/domain';

/**
 * Taxis are not part of the zone system, so they get the page's own ink colour instead of a zone
 * colour. Nothing is priced yet, so the band says so instead of showing an invented number.
 */
export function TaxiBand() {
  return (
    <section aria-labelledby="taxi-heading" className="bg-ink text-salt">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 md:grid-cols-[1fr_1.2fr] md:items-end">
        <div className="grid gap-3">
          <h2 id="taxi-heading" className="display text-[clamp(2.25rem,7vw,4rem)]">
            Taxi
          </h2>
          <p className="max-w-[44ch] text-lg">
            Drivers keep the whole fare. Before you book, you will see the base fare, the charge per
            kilometre and the charge per minute. Booking opens once those rates are set.
          </p>
        </div>
        <ul className="grid grid-cols-3 border-t-[3px] border-salt">
          {TAXI_TIERS.map((tier) => (
            <li key={tier} className="grid gap-1 pt-3 pr-3">
              <span className="display-narrow text-3xl">{TIER_PROFILES[tier].label}</span>
              <span>Seats {String(TIER_PROFILES[tier].passengerSeats)}</span>
              <span className="text-sm text-salt/85">Price not set yet</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
