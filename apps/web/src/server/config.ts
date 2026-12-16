/**
 * Settings for signing in and talking to the API. Read on the server only; nothing here is sent to
 * the browser. When AUTH_ISSUER or AUTH_CLIENT_ID is missing, sign-in is simply off (the site still
 * works for planning trips) rather than half-working.
 */
export interface AuthConfig {
  readonly issuer: string;
  readonly clientId: string;
  /** Only for confidential clients; a public client with PKCE leaves it unset. */
  readonly clientSecret: string | null;
  readonly scope: string;
  /** Where the sign-up page lives when it is not the authorization endpoint (Cognito: `/signup`). */
  readonly signUpUrl: string | null;
  /** Where to send people to end the provider's own session, with `{clientId}` and `{returnTo}`. */
  readonly logoutUrl: string | null;
  /** Dotted path to the roles array inside the access token, for display only. */
  readonly rolesClaim: string;
  /** This site's public address, used to build the redirect URI. Never taken from request headers. */
  readonly appOrigin: string;
  readonly apiUrl: string;
  readonly sessionSecret: string;
  readonly secureCookies: boolean;
}

const DEV_SECRET = 'development-only-session-secret-do-not-use-in-production';

export function authConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): AuthConfig | null {
  const issuer = env['AUTH_ISSUER'];
  const clientId = env['AUTH_CLIENT_ID'];
  if (issuer === undefined || issuer === '' || clientId === undefined || clientId === '')
    return null;

  const production = env['NODE_ENV'] === 'production';
  const secret = env['SESSION_SECRET'];
  if (production && (secret === undefined || secret.length < 32)) {
    throw new Error('SESSION_SECRET must be set to at least 32 characters in production');
  }
  const appOrigin = env['APP_ORIGIN'] ?? (production ? '' : 'http://localhost:3000');
  if (appOrigin === '') throw new Error('APP_ORIGIN must be set in production');

  return {
    issuer: issuer.replace(/\/$/, ''),
    clientId,
    clientSecret: env['AUTH_CLIENT_SECRET'] ?? null,
    scope: env['AUTH_SCOPE'] ?? 'openid profile email phone',
    signUpUrl: env['AUTH_SIGNUP_URL'] ?? null,
    logoutUrl: env['AUTH_LOGOUT_URL'] ?? null,
    rolesClaim: env['AUTH_ROLES_CLAIM'] ?? 'app_metadata.roles',
    appOrigin: appOrigin.replace(/\/$/, ''),
    apiUrl: (env['API_URL'] ?? 'http://127.0.0.1:8080').replace(/\/$/, ''),
    sessionSecret: secret ?? DEV_SECRET,
    secureCookies: appOrigin.startsWith('https://'),
  };
}
