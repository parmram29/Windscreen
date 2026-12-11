import { TAXI_TIERS, TIER_PROFILES } from '@windscreen/domain';

/**
 * Taxis are not part of the zone system, so they carry no zone colour. Nothing is priced yet, so
 * this says so instead of showing an invented number.
 */
export function TaxiBand() {
  return (
    <section aria-labelledby="taxi-heading">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-8 md:grid-cols-[1fr_1.2fr] md:items-start">
        <div className="grid gap-3">
          <h2 id="taxi-heading" className="display text-2xl sm:text-3xl">
            Taxi
          </h2>
          <p className="max-w-[44ch] text-muted">
            Drivers keep the whole fare. Before you book, you will see the base fare, the charge per
            kilometre and the charge per minute. Booking opens once those rates are set.
          </p>
        </div>
        <ul className="grid grid-cols-3 border-t border-line">
          {TAXI_TIERS.map((tier) => (
            <li key={tier} className="grid gap-1 pt-3 pr-3">
              <span className="display text-2xl">{TIER_PROFILES[tier].label}</span>
              <span>Seats {String(TIER_PROFILES[tier].passengerSeats)}</span>
              <span className="text-sm text-muted">Price not set yet</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
