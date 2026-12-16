import { z } from 'zod';
import type { FastifyZodInstance } from '../../http/types.ts';
import type { PlaceService } from './places.service.ts';

const Lat = z.coerce.number().min(-90).max(90);
const Lng = z.coerce.number().min(-180).max(180);

const SearchQuery = z.strictObject({
  q: z.string().trim().min(1).max(80),
  /** The rider's position, to put nearby results first. Both or neither. */
  lat: Lat.optional(),
  lng: Lng.optional(),
  limit: z.coerce.number().int().min(1).max(15).default(8),
});

const ReverseQuery = z.strictObject({ lat: Lat, lng: Lng });

const PlaceView = z.object({
  name: z.string(),
  kind: z.enum(['street', 'place', 'poi', 'address']),
  category: z.string(),
  area: z.string(),
  lat: z.number(),
  lng: z.number(),
  distanceMeters: z.number().int().nullable(),
});

const LabelView = z.object({
  label: z.string(),
  name: z.string().nullable(),
  area: z.string(),
  inGrenada: z.boolean(),
});

export interface PlaceRoutesDeps {
  readonly places: PlaceService;
  readonly requestsPerMinute: number;
}

/** Public: finding a place needs no account. Typing sends many requests, so the limit is higher than search's. */
export function placeRoutes(deps: PlaceRoutesDeps) {
  return async (app: FastifyZodInstance): Promise<void> => {
    const config = { rateLimit: { max: deps.requestsPerMinute, timeWindow: '1 minute' } };

    app.get(
      '/places/search',
      {
        config,
        schema: {
          summary: 'Find a street, place, business or address by name',
          querystring: SearchQuery,
          response: { 200: z.object({ items: z.array(PlaceView) }) },
        },
      },
      async (request) => {
        const { q, lat, lng, limit } = request.query;
        const near = lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
        return { items: await deps.places.search(q, near, limit) };
      },
    );

    app.get(
      '/places/reverse',
      {
        config,
        schema: {
          summary: 'Name a point on the map',
          querystring: ReverseQuery,
          response: { 200: LabelView },
        },
      },
      async (request) => deps.places.reverse(request.query),
    );
  };
}
