import { busFare, type BusFare, type FareDay } from '../bus/fares.ts';
import {
  findBusMatches,
  originTerminal,
  terminalPlaceName,
  DEFAULT_MATCHING_POLICY,
  type BusMatch,
  type MatchingPolicy,
  type TripEnd,
} from '../bus/matching.ts';
import type { BusNetwork, Terminal } from '../bus/types.ts';
import { isInServiceArea } from '../geo/geo.ts';
import { add, type Money } from '../money/money.ts';
import { DomainError } from '../shared/errors.ts';
import type { BookingOptions } from '../taxi/booking-options.ts';
import type { TaxiPricing } from '../taxi/pricing.ts';
import { quoteTrip, type NotPriced, type TaxiQuote } from '../taxi/quote.ts';
import { TAXI_TIERS, type TaxiTier } from '../taxi/tiers.ts';
import type { TravelEstimate, TravelEstimator } from './travel-estimator.ts';

export interface BusOption {
  readonly kind: 'bus';
  readonly match: BusMatch;
  readonly fare: BusFare;
}

export interface TaxiOption {
  readonly kind: 'taxi';
  readonly tier: TaxiTier;
  readonly travel: TravelEstimate;
  readonly quote: TaxiQuote | null;
  /** Set when the tier has no rates yet; the option is still shown with its time. */
  readonly notPriced: NotPriced | null;
}

/** A taxi to the terminal where a bus route starts, then that bus to the destination. */
export interface TaxiThenBusOption {
  readonly kind: 'taxi-then-bus';
  readonly taxiTo: Terminal;
  readonly taxi: TaxiOption;
  readonly bus: BusOption;
  /** Bus fare plus the Standard taxi fare, when the taxi leg is priced. */
  readonly total: Money | null;
}

export type TripOption = BusOption | TaxiOption | TaxiThenBusOption;

export interface TripRequest {
  readonly origin: TripEnd;
  readonly destination: TripEnd;
  readonly day: FareDay;
  readonly options: Pick<BookingOptions, 'pets' | 'splitBetween'>;
}

export interface TripPlannerDeps {
  readonly network: BusNetwork;
  readonly pricing: TaxiPricing;
  readonly estimator: TravelEstimator;
  readonly matching?: MatchingPolicy;
}

export interface TripPlan {
  readonly bus: readonly BusOption[];
  readonly taxi: readonly TaxiOption[];
  readonly taxiThenBus: readonly TaxiThenBusOption[];
}

const MAX_COMBINED_OPTIONS = 2;

/**
 * Builds every way to make the trip, side by side: direct buses, each taxi tier, and a taxi to a
 * bus terminal followed by the bus when no bus passes near the rider.
 */
export async function planTrip(deps: TripPlannerDeps, request: TripRequest): Promise<TripPlan> {
  for (const [label, end] of [
    ['origin', request.origin],
    ['destination', request.destination],
  ] as const) {
    if (!isInServiceArea(end.position)) {
      throw new DomainError('OUT_OF_SERVICE_AREA', `The ${label} is outside Grenada`, {
        violations: [{ path: label, message: 'Pick a place in Grenada or Carriacou' }],
      });
    }
  }

  const matching = deps.matching ?? DEFAULT_MATCHING_POLICY;
  const toBusOption = (match: BusMatch): BusOption => ({
    kind: 'bus',
    match,
    fare: busFare(deps.network, match.route, request.day),
  });

  const bus = findBusMatches(deps.network, request.origin, request.destination, matching).map(
    toBusOption,
  );

  const direct = await deps.estimator.estimate(
    request.origin.position,
    request.destination.position,
  );
  const taxi = TAXI_TIERS.map((tier) => taxiOption(deps.pricing, tier, direct, request.options));

  const taxiThenBus = bus.length > 0 ? [] : await viaTerminal(deps, request, toBusOption, matching);
  return { bus, taxi, taxiThenBus };
}

function taxiOption(
  pricing: TaxiPricing,
  tier: TaxiTier,
  travel: TravelEstimate,
  options: TripRequest['options'],
): TaxiOption {
  const result = quoteTrip(pricing, tier, travel, options);
  return result.ok
    ? { kind: 'taxi', tier, travel, quote: result.value, notPriced: null }
    : { kind: 'taxi', tier, travel, quote: null, notPriced: result.error };
}

async function viaTerminal(
  deps: TripPlannerDeps,
  request: TripRequest,
  toBusOption: (match: BusMatch) => BusOption,
  matching: MatchingPolicy,
): Promise<TaxiThenBusOption[]> {
  const options: TaxiThenBusOption[] = [];

  for (const terminal of deps.network.terminals) {
    const fromTerminal: TripEnd = {
      position: terminal.position,
      placeNames: [terminalPlaceName(terminal)],
    };
    const best = findBusMatches(deps.network, fromTerminal, request.destination, matching).find(
      (match) => originTerminal(match.route, deps.network.terminals)?.id === terminal.id,
    );
    if (best === undefined) continue;

    const travel = await deps.estimator.estimate(request.origin.position, terminal.position);
    const taxi = taxiOption(deps.pricing, 'standard', travel, request.options);
    const busLeg = toBusOption(best);
    options.push({
      kind: 'taxi-then-bus',
      taxiTo: terminal,
      taxi,
      bus: busLeg,
      total: taxi.quote === null ? null : add(taxi.quote.total, busLeg.fare.total),
    });
  }

  return options
    .sort((a, b) => a.taxi.travel.durationSeconds - b.taxi.travel.durationSeconds)
    .slice(0, MAX_COMBINED_OPTIONS);
}
