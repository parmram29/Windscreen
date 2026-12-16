import swagger from '@fastify/swagger';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { JWTVerifyGetKey } from 'jose';
import { authPlugin } from './http/plugins/auth.ts';
import { errorHandlerPlugin } from './http/plugins/error-handler.ts';
import { securityPlugin } from './http/plugins/security.ts';
import type { FastifyZodInstance } from './http/types.ts';
import type { AuditLog } from './modules/audit/audit.service.ts';
import { busRoutes } from './modules/bus/bus.routes.ts';
import type { LocalDocumentStore } from './infra/storage/local-document-store.ts';
import { localStorageRoutes } from './infra/storage/local-storage.routes.ts';
import type { ComplianceService } from './modules/drivers/compliance.service.ts';
import { documentRoutes } from './modules/drivers/documents.routes.ts';
import type { DocumentService } from './modules/drivers/documents.service.ts';
import { driverRoutes } from './modules/drivers/drivers.routes.ts';
import type { DriverService } from './modules/drivers/drivers.service.ts';
import { healthRoutes } from './modules/health/health.routes.ts';
import { presenceRoutes } from './modules/presence/presence.routes.ts';
import type { PresenceService } from './modules/presence/presence.service.ts';
import { placeRoutes } from './modules/places/places.routes.ts';
import type { PlaceService } from './modules/places/places.service.ts';
import { rideRoutes } from './modules/rides/rides.routes.ts';
import type { RideService } from './modules/rides/rides.service.ts';
import { tripRoutes } from './modules/trips/trips.routes.ts';
import type { TripService } from './modules/trips/trips.service.ts';
import type { BusNetwork } from '@windscreen/domain';

/** Everything the HTTP layer needs, built by the composition root (container.ts) or a test. */
export interface AppDeps {
  readonly network: BusNetwork;
  readonly places: PlaceService;
  readonly presence: PresenceService;
  readonly trips: TripService;
  readonly drivers: DriverService;
  readonly documents: DocumentService;
  readonly compliance: ComplianceService;
  readonly rides: RideService;
  readonly audit: AuditLog;
  /** Present only when DOCUMENT_STORE=local: serves the signed upload and view links. */
  readonly localStore?: LocalDocumentStore;
  readonly pingDatabase: () => Promise<void>;
  readonly auth: {
    readonly getKey: JWTVerifyGetKey;
    readonly issuer: string;
    readonly audience: string;
    readonly audienceClaim?: 'aud' | 'client_id';
    readonly rolesClaim: string;
  };
  readonly http: {
    readonly corsOrigins: readonly string[];
    readonly requestsPerMinute: number;
    readonly searchRequestsPerMinute: number;
    readonly placesRequestsPerMinute: number;
    readonly nearbyRequestsPerMinute: number;
    readonly trustProxyHops: number;
  };
  /** Omit for a silent app, as in tests. */
  readonly logger?: FastifyBaseLogger;
}

/** Logged request fields never include credentials or personal details (ASVS V16). */
export const LOG_REDACTIONS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-goog-api-key"]',
  '*.phone',
  '*.plateNumber',
  '*.pin',
  '*.token',
];

export async function buildApp(deps: AppDeps): Promise<FastifyZodInstance> {
  const app = Fastify({
    ...(deps.logger === undefined ? { logger: false } : { loggerInstance: deps.logger }),
    // Trust X-Forwarded-For only for the configured number of proxy hops, so a client cannot
    // spoof its address to dodge rate limits.
    trustProxy: (_address: string, hop: number) => hop < deps.http.trustProxyHops,
    bodyLimit: 16 * 1024,
    // Request ids are generated here, never taken from a client header that could forge them.
    genReqId: () => crypto.randomUUID(),
    routerOptions: { maxParamLength: 100 },
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  // Responses are serialised through their schemas, which drops any field not declared there.
  app.setSerializerCompiler(serializerCompiler);

  await app.register(errorHandlerPlugin);
  await app.register(authPlugin, deps.auth);
  await app.register(securityPlugin, {
    corsOrigins: deps.http.corsOrigins,
    requestsPerMinute: deps.http.requestsPerMinute,
  });
  await app.register(swagger, {
    openapi: {
      info: { title: 'Windscreen API', version: '1' },
      components: {
        securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      },
    },
    transform: jsonSchemaTransform,
  });

  await app.register(healthRoutes({ pingDatabase: deps.pingDatabase }));
  await app.register(
    async (v1: FastifyZodInstance) => {
      await v1.register(busRoutes(deps.network));
      await v1.register(
        tripRoutes({
          trips: deps.trips,
          searchRequestsPerMinute: deps.http.searchRequestsPerMinute,
        }),
      );
      await v1.register(
        placeRoutes({
          places: deps.places,
          requestsPerMinute: deps.http.placesRequestsPerMinute,
        }),
      );
      await v1.register(driverRoutes({ drivers: deps.drivers, audit: deps.audit }));
      await v1.register(
        documentRoutes({
          documents: deps.documents,
          compliance: deps.compliance,
          audit: deps.audit,
        }),
      );
      await v1.register(
        presenceRoutes({
          presence: deps.presence,
          nearbyRequestsPerMinute: deps.http.nearbyRequestsPerMinute,
        }),
      );
      await v1.register(rideRoutes({ rides: deps.rides }));
      if (deps.localStore !== undefined) await v1.register(localStorageRoutes(deps.localStore));
      v1.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
    },
    { prefix: '/v1' },
  );

  return app;
}
