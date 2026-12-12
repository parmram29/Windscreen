import type { BookingOptions } from '@windscreen/domain';
import type { z } from 'zod';
import type { FastifyZodInstance } from '../../http/types.ts';
import type { TripService } from './trips.service.ts';
import {
  HourlyQuoteBody,
  HourlyQuoteView,
  SearchBody,
  toNotPricedView,
  toQuoteView,
  toTripPlanView,
  TripPlanView,
} from './trips.schemas.ts';

export interface TripRoutesDeps {
  readonly trips: TripService;
  readonly searchRequestsPerMinute: number;
}

/** Search and quotes are public, so riders can compare before signing in. */
export function tripRoutes(deps: TripRoutesDeps) {
  return async (app: FastifyZodInstance): Promise<void> => {
    // Each search may call a paid routing API, so it has its own, tighter limit.
    const config = { rateLimit: { max: deps.searchRequestsPerMinute, timeWindow: '1 minute' } };

    app.post(
      '/trips/search',
      {
        config,
        schema: {
          summary: 'Every way to make a trip: buses, taxis, and taxi to a bus',
          body: SearchBody,
          response: { 200: TripPlanView },
        },
      },
      async (request) => {
        const { origin, destination, departAt, options } = request.body;
        const plan = await deps.trips.search({
          origin,
          destination,
          ...(departAt === undefined ? {} : { departAt: new Date(departAt) }),
          options: toBookingOptions(options),
        });
        return toTripPlanView(plan);
      },
    );

    app.post(
      '/taxi/quotes/hourly',
      {
        config,
        schema: {
          summary: 'Price hourly hire of a taxi',
          body: HourlyQuoteBody,
          response: { 200: HourlyQuoteView },
        },
      },
      async (request) => {
        const { tier, hours, options } = request.body;
        const result = deps.trips.quoteHourly(tier, hours, toBookingOptions(options));
        return result.ok
          ? { quote: toQuoteView(result.value), notPriced: null }
          : { quote: null, notPriced: toNotPricedView(result.error) };
      },
    );
  };
}

/** Drops absent optional fields, as the domain types use exact optional properties. */
function toBookingOptions(body: z.infer<typeof SearchBody>['options']): BookingOptions {
  return {
    passengers: body.passengers,
    ...(body.pets === undefined ? {} : { pets: body.pets }),
    ...(body.splitBetween === undefined ? {} : { splitBetween: body.splitBetween }),
  };
}
