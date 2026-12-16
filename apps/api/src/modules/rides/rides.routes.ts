import { z } from 'zod';
import { requireSignedIn } from '../../http/plugins/auth.ts';
import type { FastifyZodInstance } from '../../http/types.ts';
import type { RideService } from './rides.service.ts';
import {
  CancelBody,
  IdempotencyHeaders,
  LocationBody,
  OpenRequestsQuery,
  OpenRequestView,
  RideIdParams,
  RideRequestBody,
  RideView,
  SharedRideView,
  ShareTokenParams,
  ShareView,
  StartBody,
  toOpenRequestView,
  toRideView,
  toSharedRideView,
} from './rides.schemas.ts';

export interface RideRoutesDeps {
  readonly rides: RideService;
}

/** Responses about a live ride hold positions and a PIN, so nothing on the way may cache them. */
const NO_STORE = 'no-store';

export function rideRoutes(deps: RideRoutesDeps) {
  return async (app: FastifyZodInstance): Promise<void> => {
    const signedIn = requireSignedIn();

    app.post(
      '/rides',
      {
        preHandler: signedIn,
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
        schema: {
          summary: 'Book a taxi',
          headers: IdempotencyHeaders,
          body: RideRequestBody,
          response: { 200: RideView, 201: RideView },
        },
      },
      async (request, reply) => {
        const principal = await app.authenticate(request);
        const { pickup, dropoff, tier, options } = request.body;
        const { ride, replayed } = await deps.rides.request(
          principal,
          {
            pickup,
            dropoff,
            tier,
            options: {
              passengers: options.passengers,
              ...(options.pets === undefined ? {} : { pets: options.pets }),
              ...(options.splitBetween === undefined ? {} : { splitBetween: options.splitBetween }),
            },
          },
          request.headers['idempotency-key'],
          request.id,
        );
        const view = await deps.rides.get(principal, ride.id);
        return reply
          .status(replayed ? 200 : 201)
          .header('cache-control', NO_STORE)
          .send(toRideView(view));
      },
    );

    app.get(
      '/rides/current',
      {
        preHandler: signedIn,
        schema: {
          summary: 'The ride you are in right now, as rider or driver',
          response: { 200: z.object({ ride: RideView.nullable() }) },
        },
      },
      async (request, reply) => {
        const view = await deps.rides.current(await app.authenticate(request), request.id);
        return reply
          .header('cache-control', NO_STORE)
          .send({ ride: view === null ? null : toRideView(view) });
      },
    );

    app.get(
      '/rides/:id',
      {
        preHandler: signedIn,
        schema: { summary: 'A ride you are in', params: RideIdParams, response: { 200: RideView } },
      },
      async (request, reply) => {
        const view = await deps.rides.get(await app.authenticate(request), request.params.id);
        return reply.header('cache-control', NO_STORE).send(toRideView(view));
      },
    );

    app.get(
      '/driver/ride-requests',
      {
        preHandler: signedIn,
        schema: {
          summary: 'Open ride requests for your tier',
          querystring: OpenRequestsQuery,
          response: { 200: z.object({ items: z.array(OpenRequestView) }) },
        },
      },
      async (request, reply) => {
        const rides = await deps.rides.openRequests(
          await app.authenticate(request),
          request.query.limit,
        );
        return reply
          .header('cache-control', NO_STORE)
          .send({ items: rides.map(toOpenRequestView) });
      },
    );

    for (const step of ['accept', 'arrive', 'complete'] as const) {
      app.post(
        `/rides/:id/${step}`,
        {
          preHandler: signedIn,
          schema: {
            summary:
              step === 'complete' ? 'End the ride (driver or rider)' : `Driver: ${step} the ride`,
            params: RideIdParams,
            response: { 200: RideView },
          },
        },
        async (request, reply) => {
          const view = await deps.rides.act(
            await app.authenticate(request),
            request.params.id,
            { type: step },
            request.id,
          );
          return reply.header('cache-control', NO_STORE).send(toRideView(view));
        },
      );
    }

    app.post(
      '/rides/:id/start',
      {
        preHandler: signedIn,
        // Tries are also capped per ride; this slows guessing across rides from one address.
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
        schema: {
          summary: "Driver: start the ride with the rider's PIN",
          params: RideIdParams,
          body: StartBody,
          response: { 200: RideView },
        },
      },
      async (request, reply) => {
        const view = await deps.rides.act(
          await app.authenticate(request),
          request.params.id,
          { type: 'start', pin: request.body.pin },
          request.id,
        );
        return reply.header('cache-control', NO_STORE).send(toRideView(view));
      },
    );

    app.post(
      '/rides/:id/cancel',
      {
        preHandler: signedIn,
        schema: {
          summary: 'Cancel before pick-up',
          params: RideIdParams,
          body: CancelBody,
          response: { 200: RideView },
        },
      },
      async (request, reply) => {
        const view = await deps.rides.act(
          await app.authenticate(request),
          request.params.id,
          { type: 'cancel', reason: request.body.reason },
          request.id,
        );
        return reply.header('cache-control', NO_STORE).send(toRideView(view));
      },
    );

    app.put(
      '/rides/:id/location',
      {
        preHandler: signedIn,
        config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
        schema: {
          summary: 'Send your current position to the other person in the ride',
          params: RideIdParams,
          body: LocationBody,
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        await deps.rides.updateLocation(
          await app.authenticate(request),
          request.params.id,
          request.body,
        );
        return reply.status(204).send(null);
      },
    );

    app.post(
      '/rides/:id/shares',
      {
        preHandler: signedIn,
        schema: {
          summary: 'Rider: share the trip with someone you trust',
          params: RideIdParams,
          response: { 201: ShareView },
        },
      },
      async (request, reply) => {
        const share = await deps.rides.share(
          await app.authenticate(request),
          request.params.id,
          request.id,
        );
        return reply
          .status(201)
          .header('cache-control', NO_STORE)
          .send({ token: share.token, expiresAt: share.expiresAt.toISOString() });
      },
    );

    app.delete(
      '/rides/:id/shares',
      {
        preHandler: signedIn,
        schema: {
          summary: 'Rider: stop sharing the trip',
          params: RideIdParams,
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        await deps.rides.stopSharing(
          await app.authenticate(request),
          request.params.id,
          request.id,
        );
        return reply.status(204).send(null);
      },
    );

    app.get(
      '/shared-rides/:token',
      {
        // The token is in the path, so this route writes no request log lines that would hold it.
        logLevel: 'warn',
        config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
        schema: {
          summary: 'Follow a trip someone shared with you',
          params: ShareTokenParams,
          response: { 200: SharedRideView },
        },
      },
      async (request, reply) => {
        const shared = await deps.rides.shared(request.params.token);
        return reply.header('cache-control', NO_STORE).send(toSharedRideView(shared));
      },
    );
  };
}
