import type { NextRequest, NextResponse } from 'next/server';
import { authConfig, type AuthConfig } from './config';
import { refresh, type Tokens } from './oidc';
import { seal, unseal } from './seal';

/*
 * The browser holds two encrypted, HTTP-only cookies and never a token it can read:
 *   ws_session  the access token and who the user is
 *   ws_refresh  the refresh token, kept apart so neither cookie nears the 4 KB limit
 * and one short-lived `ws_flow` while a sign-in is in progress.
 */
const PREFIX = (config: AuthConfig): string => (config.secureCookies ? '__Host-' : '');
export const cookieNames = (config: AuthConfig) =>
  ({
    session: `${PREFIX(config)}ws_session`,
    refresh: `${PREFIX(config)}ws_refresh`,
    flow: `${PREFIX(config)}ws_flow`,
  }) as const;

export interface SessionData {
  readonly accessToken: string;
  /** Epoch seconds when the access token stops working. */
  readonly expiresAt: number;
  readonly name: string;
  readonly email: string;
  readonly roles: readonly string[];
}

export interface FlowData {
  readonly state: string;
  readonly nonce: string;
  readonly verifier: string;
  readonly returnTo: string;
}

const cookieOptions = (config: AuthConfig, maxAge: number) =>
  ({
    httpOnly: true,
    secure: config.secureCookies,
    sameSite: 'lax',
    path: '/',
    maxAge,
  }) as const;

/** Only paths on this site: never a full URL, so sign-in cannot be used to bounce to another site. */
export function safeReturnTo(value: string | null, fallback = '/account'): string {
  if (value === null || !/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/?#]*$/.test(value)) return fallback;
  if (value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}

function claims(token: string): Record<string, unknown> {
  try {
    const part = token.split('.')[1] ?? '';
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function rolesIn(payload: Record<string, unknown>, path: string): string[] {
  let value: unknown = payload;
  for (const key of path.split('.')) {
    value =
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[key]
        : undefined;
  }
  return Array.isArray(value)
    ? value.filter((role): role is string => typeof role === 'string')
    : [];
}

/** Builds the session from tokens we have just received directly from the provider. */
export function sessionFrom(
  config: AuthConfig,
  tokens: Tokens,
  identity: Record<string, unknown>,
): SessionData {
  const access = claims(tokens.accessToken);
  const text = (key: string): string => (typeof identity[key] === 'string' ? identity[key] : '');
  return {
    accessToken: tokens.accessToken,
    expiresAt: Math.floor(Date.now() / 1000) + tokens.expiresIn,
    name: text('name') || (typeof access['name'] === 'string' ? access['name'] : ''),
    email: text('email') || (typeof access['email'] === 'string' ? access['email'] : ''),
    roles: rolesIn(access, config.rolesClaim),
  };
}

export function writeSession(
  response: NextResponse,
  config: AuthConfig,
  session: SessionData,
  refreshToken: string | null,
): void {
  const names = cookieNames(config);
  response.cookies.set(
    names.session,
    seal(session, config.sessionSecret),
    cookieOptions(config, 8 * 3600),
  );
  if (refreshToken !== null) {
    response.cookies.set(
      names.refresh,
      seal({ token: refreshToken }, config.sessionSecret),
      cookieOptions(config, 30 * 86_400),
    );
  }
}

export function clearSession(response: NextResponse, config: AuthConfig): void {
  const names = cookieNames(config);
  for (const name of [names.session, names.refresh, names.flow]) {
    response.cookies.set(name, '', { ...cookieOptions(config, 0), maxAge: 0 });
  }
}

export function writeFlow(response: NextResponse, config: AuthConfig, flow: FlowData): void {
  response.cookies.set(
    cookieNames(config).flow,
    seal(flow, config.sessionSecret),
    cookieOptions(config, 600),
  );
}

export function readFlow(request: NextRequest, config: AuthConfig): FlowData | null {
  return unseal<FlowData>(
    request.cookies.get(cookieNames(config).flow)?.value,
    config.sessionSecret,
  );
}

export interface Current {
  readonly config: AuthConfig;
  readonly session: SessionData | null;
  /** Set when a refresh produced a newer session that the response must store. */
  readonly renewed: { readonly session: SessionData; readonly refreshToken: string | null } | null;
}

/**
 * Who is making this request. An access token within a minute of expiry is swapped for a new one
 * using the refresh token, so a signed-in person is not asked to sign in again every 15 minutes.
 */
export async function currentSession(request: NextRequest): Promise<Current | null> {
  const config = authConfig();
  if (config === null) return null;
  const names = cookieNames(config);
  const session = unseal<SessionData>(
    request.cookies.get(names.session)?.value,
    config.sessionSecret,
  );
  const now = Math.floor(Date.now() / 1000);
  if (session !== null && session.expiresAt - 60 > now) return { config, session, renewed: null };

  const saved = unseal<{ token: string }>(
    request.cookies.get(names.refresh)?.value,
    config.sessionSecret,
  );
  if (saved === null) return { config, session: null, renewed: null };
  try {
    const tokens = await refresh(config, saved.token);
    const next = sessionFrom(config, tokens, { name: session?.name, email: session?.email });
    return {
      config,
      session: next,
      renewed: { session: next, refreshToken: tokens.refreshToken ?? saved.token },
    };
  } catch {
    return { config, session: null, renewed: null };
  }
}
