import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { AuthConfig } from './config';

/** Authorization code flow with PKCE against any OpenID Connect provider (ADR 0011, RFC 10017 BFF). */

interface Discovery {
  readonly authorization_endpoint: string;
  readonly token_endpoint: string;
  readonly jwks_uri: string;
}

let cached: { readonly issuer: string; readonly at: number; readonly doc: Discovery } | null = null;
const jwksSets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

async function discover(config: AuthConfig): Promise<Discovery> {
  if (cached?.issuer === config.issuer && Date.now() - cached.at < 10 * 60_000) return cached.doc;
  const response = await fetch(`${config.issuer}/.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`Provider discovery failed (${String(response.status)})`);
  const doc = (await response.json()) as Discovery;
  cached = { issuer: config.issuer, at: Date.now(), doc };
  return doc;
}

const random = (bytes: number): string => randomBytes(bytes).toString('base64url');

export interface AuthStart {
  readonly url: string;
  readonly flow: { readonly state: string; readonly nonce: string; readonly verifier: string };
}

export async function startAuthorization(
  config: AuthConfig,
  options: { readonly signUp: boolean },
): Promise<AuthStart> {
  const doc = await discover(config);
  const flow = { state: random(24), nonce: random(24), verifier: random(32) };
  const url = new URL(
    options.signUp && config.signUpUrl !== null ? config.signUpUrl : doc.authorization_endpoint,
  );
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', `${config.appOrigin}/auth/callback`);
  url.searchParams.set('scope', config.scope);
  url.searchParams.set('state', flow.state);
  url.searchParams.set('nonce', flow.nonce);
  url.searchParams.set(
    'code_challenge',
    createHash('sha256').update(flow.verifier).digest('base64url'),
  );
  url.searchParams.set('code_challenge_method', 'S256');
  if (options.signUp) url.searchParams.set('screen_hint', 'signup');
  return { url: url.toString(), flow };
}

export interface Tokens {
  readonly accessToken: string;
  readonly idToken: string | null;
  readonly refreshToken: string | null;
  /** Seconds until the access token stops working. */
  readonly expiresIn: number;
}

async function tokenRequest(config: AuthConfig, form: URLSearchParams): Promise<Tokens> {
  const doc = await discover(config);
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' };
  if (config.clientSecret === null) form.set('client_id', config.clientId);
  else {
    headers['authorization'] =
      `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`;
  }
  const response = await fetch(doc.token_endpoint, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(8_000),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || typeof data['access_token'] !== 'string') {
    throw new Error(
      `Token request refused (${typeof data['error'] === 'string' ? data['error'] : String(response.status)})`,
    );
  }
  return {
    accessToken: data['access_token'],
    idToken: typeof data['id_token'] === 'string' ? data['id_token'] : null,
    refreshToken: typeof data['refresh_token'] === 'string' ? data['refresh_token'] : null,
    expiresIn: typeof data['expires_in'] === 'number' ? data['expires_in'] : 900,
  };
}

export function exchangeCode(config: AuthConfig, code: string, verifier: string): Promise<Tokens> {
  return tokenRequest(
    config,
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: `${config.appOrigin}/auth/callback`,
    }),
  );
}

export function refresh(config: AuthConfig, refreshToken: string): Promise<Tokens> {
  return tokenRequest(
    config,
    new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  );
}

/** Verifies the ID token (signature, issuer, audience, expiry) and that it answers our request. */
export async function verifyIdToken(
  config: AuthConfig,
  idToken: string,
  nonce: string,
): Promise<JWTPayload> {
  const doc = await discover(config);
  let keys = jwksSets.get(doc.jwks_uri);
  if (keys === undefined) {
    keys = createRemoteJWKSet(new URL(doc.jwks_uri), { timeoutDuration: 5_000 });
    jwksSets.set(doc.jwks_uri, keys);
  }
  const { payload } = await jwtVerify(idToken, keys, {
    issuer: config.issuer,
    audience: config.clientId,
    algorithms: ['RS256', 'ES256', 'EdDSA'],
    clockTolerance: 5,
  });
  if (payload['nonce'] !== nonce) throw new Error('The sign-in response was not for this request');
  return payload;
}
