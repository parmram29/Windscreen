import { DomainError, type BusNetwork, type BusRoute } from '@windscreen/domain';
import { z } from 'zod';
import { MoneyView, toMoneyView } from '../../http/money.ts';
import type { FastifyZodInstance } from '../../http/types.ts';

const ZoneView = z.object({
  id: z.string(),
  name: z.string(),
  stickerColour: z.string(),
  colourHex: z.string(),
});

const RouteView = z.object({
  code: z.string(),
  name: z.string(),
  zoneId: z.string(),
  adultFare: MoneyView,
  places: z.array(z.object({ name: z.string(), role: z.enum(['origin', 'via', 'destination']) })),
  hasRoadShape: z.boolean(),
});

const toRouteView = (route: BusRoute): z.infer<typeof RouteView> => ({
  code: route.code,
  name: route.longName,
  zoneId: route.zoneId,
  adultFare: toMoneyView(route.adultFare),
  places: route.places.map(({ name, role }) => ({ name, role })),
  hasRoadShape: route.shape !== null,
});

/** Public, read-only bus network. Responses may be cached by browsers and CDNs for an hour. */
export function busRoutes(network: BusNetwork) {
  return async (app: FastifyZodInstance): Promise<void> => {
    app.addHook('onSend', async (_request, reply) => {
      if (reply.statusCode === 200) reply.header('Cache-Control', 'public, max-age=3600');
    });

    app.get(
      '/bus/zones',
      {
        schema: {
          summary: 'Bus zones and their windscreen sticker colours',
          response: { 200: z.object({ items: z.array(ZoneView) }) },
        },
      },
      async () => ({
        items: [...network.zones.values()].map(({ id, name, stickerColour, colourHex }) => ({
          id,
          name,
          stickerColour,
          colourHex,
        })),
      }),
    );

    app.get(
      '/bus/routes',
      {
        schema: {
          summary: 'Bus routes, optionally for one zone',
          querystring: z.strictObject({
            zone: z
              .string()
              .regex(/^zone-[A-Z0-9]{1,3}$/)
              .optional(),
          }),
          response: { 200: z.object({ feedVersion: z.string(), items: z.array(RouteView) }) },
        },
      },
      async (request) => ({
        feedVersion: network.feedVersion,
        items: network.routes
          .filter(
            (route) => request.query.zone === undefined || route.zoneId === request.query.zone,
          )
          .map(toRouteView),
      }),
    );

    app.get(
      '/bus/routes/:code',
      {
        schema: {
          summary: 'One bus route by the code on the bus, such as 1C',
          params: z.strictObject({ code: z.string().regex(/^[0-9]{1,2}[A-Z]{0,4}$/) }),
          response: { 200: RouteView },
        },
      },
      async (request) => {
        const route = network.routes.find((r) => r.code === request.params.code);
        if (route === undefined) throw new DomainError('NOT_FOUND', 'No bus route has that code');
        return toRouteView(route);
      },
    );
  };
}
