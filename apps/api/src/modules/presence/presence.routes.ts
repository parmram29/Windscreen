import { PRESENCE_POLICY, TAXI_TIERS } from '@windscreen/domain';
import { z } from 'zod';
import { requireSignedIn } from '../../http/plugins/auth.ts';
import type { FastifyZodInstance } from '../../http/types.ts';
import type { PresenceService } from './presence.service.ts';

const Position = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const NearbyQuery = z.strictObject({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(200).max(PRESENCE_POLICY.nearbyRadiusMeters).optional(),
});

const TierSummary = z.object({ count: z.number().int(), minutesAway: z.number().int().nullable() });

const NearbyView = z.object({
  drivers: z.array(
    z.object({
      position: Position,
      tier: z.enum(TAXI_TIERS),
      minutesAway: z.number().int(),
    }),
  ),
  byTier: z.object({ standard: TierSummary, xl: TierSummary, deluxe: TierSummary }),
});

export interface PresenceRoutesDeps {
  readonly presence: PresenceService;
  readonly nearbyRequestsPerMinute: number;
}

export function presenceRoutes(deps: PresenceRoutesDeps) {
  return async (app: FastifyZodInstance): Promise<void> => {
    const signedIn = requireSignedIn();

    app.put(
      '/driver/presence',
      {
        preHandler: signedIn,
        // A phone reports every few seconds; this leaves room for retries without allowing floods.
        config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
        schema: {
          summary: 'Go online, or report your position while online',
          body: Position,
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        await deps.presence.report(await app.authenticate(request), request.body);
        return reply.status(204).header('cache-control', 'no-store').send(null);
      },
    );

    app.delete(
      '/driver/presence',
      {
        preHandler: signedIn,
        schema: { summary: 'Go offline', response: { 204: z.null() } },
      },
      async (request, reply) => {
        await deps.presence.goOffline(await app.authenticate(request));
        return reply.status(204).header('cache-control', 'no-store').send(null);
      },
    );

    app.get(
      '/driver/presence',
      {
        preHandler: signedIn,
        schema: {
          summary: 'Whether you are shown as online',
          response: { 200: z.object({ online: z.boolean(), position: Position.nullable() }) },
        },
      },
      async (request, reply) => {
        const position = await deps.presence.mine(await app.authenticate(request));
        return reply
          .header('cache-control', 'no-store')
          .send({ online: position !== null, position });
      },
    );

    // Public, like place search, so the map can show cars before sign-in. Positions are blurred
    // and carry no identity (docs/adr/0013).
    app.get(
      '/drivers/nearby',
      {
        config: { rateLimit: { max: deps.nearbyRequestsPerMinute, timeWindow: '1 minute' } },
        schema: {
          summary: 'Cars near a point, for the rider’s map',
          querystring: NearbyQuery,
          response: { 200: NearbyView },
        },
      },
      async (request, reply) => {
        const { lat, lng, radiusMeters } = request.query;
        const view = await deps.presence.nearby({ lat, lng }, radiusMeters);
        return reply.header('cache-control', 'no-store').send(view);
      },
    );
  };
}
