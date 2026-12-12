import {
  DomainError,
  grenadaDate,
  planTrip,
  quoteHourly,
  validateBookingOptions,
  type BookingOptions,
  type BusNetwork,
  type FareDay,
  type NotPriced,
  type Result,
  type TaxiPricing,
  type TaxiQuote,
  type TaxiTier,
  type TravelEstimator,
  type TripEnd,
  type TripPlan,
} from '@windscreen/domain';

export interface TripServiceDeps {
  readonly network: BusNetwork;
  readonly pricing: TaxiPricing;
  readonly estimator: TravelEstimator;
  /** Grenada public holidays as YYYY-MM-DD; buses charge the holiday surcharge on these. */
  readonly publicHolidays: ReadonlySet<string>;
  readonly now: () => Date;
}

export interface SearchInput {
  readonly origin: TripEnd;
  readonly destination: TripEnd;
  /** When the rider wants to travel; defaults to now. */
  readonly departAt?: Date;
  readonly options: BookingOptions;
}

/** Application service for trip search and taxi quotes. Holds no state between requests. */
export class TripService {
  readonly #deps: TripServiceDeps;

  public constructor(deps: TripServiceDeps) {
    this.#deps = deps;
  }

  public async search(input: SearchInput): Promise<TripPlan> {
    // Seat limits differ by tier, so only the options that apply to every tier are checked here;
    // each taxi option carries its own seat count for the client to show.
    this.#assertValid('xl', input.options);
    return planTrip(
      { network: this.#deps.network, pricing: this.#deps.pricing, estimator: this.#deps.estimator },
      {
        origin: input.origin,
        destination: input.destination,
        day: this.#fareDay(input.departAt ?? this.#deps.now()),
        options: input.options,
      },
    );
  }

  public quoteHourly(
    tier: TaxiTier,
    hours: number,
    options: BookingOptions,
  ): Result<TaxiQuote, NotPriced> {
    this.#assertValid(tier, options);
    return quoteHourly(this.#deps.pricing, tier, hours, options);
  }

  #fareDay(at: Date): FareDay {
    const date = grenadaDate(at);
    return { date, isPublicHoliday: this.#deps.publicHolidays.has(date) };
  }

  #assertValid(tier: TaxiTier, options: BookingOptions): void {
    const violations = validateBookingOptions(tier, options, this.#deps.now());
    if (violations.length > 0) {
      throw new DomainError('INVALID_BOOKING_OPTIONS', 'Some booking options need changing', {
        violations,
      });
    }
  }
}
