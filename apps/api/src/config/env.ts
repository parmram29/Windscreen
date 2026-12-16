import { z } from 'zod';

/**
 * Every setting the API reads from its environment (Twelve-Factor III). The process refuses to
 * start when a value is missing or malformed, so a misconfiguration fails at deploy time instead
 * of on a rider's request. Secrets are only ever read from here, never from files in the repo.
 */
const csv = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(8080),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    /** Number of proxy hops in front of the API whose X-Forwarded-For can be trusted. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Browser origins allowed to call the API, comma separated. Empty means none. */
    CORS_ORIGINS: csv,

    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(120),
    SEARCH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(30),

    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** Require TLS with certificate checks to the database. Only `false` for local development. */
    DATABASE_TLS: booleanFlag.default(true),

    AUTH_ISSUER: z.url(),
    AUTH_AUDIENCE: z.string().min(1),
    /** `client_id` for Amazon Cognito access tokens, which have no `aud` (ADR 0011). */
    AUTH_AUDIENCE_CLAIM: z.enum(['aud', 'client_id']).default('aud'),
    /** https in production; plain http is allowed only for the local dev provider. */
    AUTH_JWKS_URL: z.url({ protocol: /^https?$/ }),
    /** Dotted path to the array of Windscreen roles inside the access token. */
    AUTH_ROLES_CLAIM: z.string().default('app_metadata.roles'),

    /** Where driver documents live. `local` writes to disk for development; refused in production. */
    DOCUMENT_STORE: z.enum(['none', 'local']).default('none'),
    LOCAL_STORAGE_DIR: z.string().default('.dev-storage'),
    /** The address a browser reaches the API's dev-storage routes at (through the web server). */
    LOCAL_STORAGE_PUBLIC_URL: z.url().default('http://localhost:3000/api/v1/dev-storage'),
    LOCAL_STORAGE_SECRET: z.string().min(32).optional(),

    GTFS_DIR: z.string().default('../../data/gtfs'),
    /** The searchable list of named places, built by `npm run osm:search` from OpenStreetMap. */
    PLACES_FILE: z.string().default('../../data/osm/search-index.json'),
    PLACES_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(90),
    /** The rider's map asks for nearby cars every few seconds. */
    NEARBY_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(60),
    /**
     * A Nominatim-compatible address server to add results the local list lacks. Not the public
     * openstreetmap.org instance, whose policy forbids autocomplete.
     */
    GEOCODER_URL: z.url().optional(),
    /** Path to the JSON file with taxi rates. Absent means no tier is priced yet. */
    TAXI_PRICING_FILE: z.string().optional(),
    /** Server-side key for road distances. Absent means straight-line estimates, labelled as such. */
    GOOGLE_MAPS_API_KEY: z.string().min(20).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.DATABASE_TLS) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_TLS'],
        message: 'TLS is required in production',
      });
    }
    if (env.DOCUMENT_STORE === 'local' && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['DOCUMENT_STORE'],
        message: 'Local disk storage is for development only',
      });
    }
    if (env.DOCUMENT_STORE === 'local' && env.LOCAL_STORAGE_SECRET === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['LOCAL_STORAGE_SECRET'],
        message: 'Set a secret of at least 32 characters to sign storage links',
      });
    }
    if (env.NODE_ENV === 'production' && !env.AUTH_JWKS_URL.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_JWKS_URL'],
        message: 'The key set must be served over https in production',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

export class ConfigError extends Error {
  public constructor(issues: readonly string[]) {
    super(`Invalid configuration:\n  ${issues.join('\n  ')}`);
    this.name = 'ConfigError';
  }
}

/** Parses the environment. Error messages name the variable but never echo its value. */
export function loadEnv(source: Readonly<Record<string, string | undefined>> = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  return result.data;
}
