/**
 * A small OpenID Connect provider for local development (ADR 0011). It speaks the same protocol as
 * Amazon Cognito (authorization code with PKCE, a token endpoint, a key set), so the web server and
 * the API run exactly as they will in production, with only the environment values changed.
 *
 *   npm run dev:idp        listens on http://127.0.0.1:9000
 *
 * It keeps users and its signing key in .dev-idp/state.json, hashes passwords with scrypt, and
 * refuses to run in production. It is not a place to put real people's accounts.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import { exportJWK, generateKeyPair, importJWK, SignJWT, type JWK } from 'jose';

if (process.env['NODE_ENV'] === 'production') {
  throw new Error('The development identity provider must not run in production');
}

const HOST = process.env['DEV_IDP_HOST'] ?? '127.0.0.1';
const PORT = Number(process.env['DEV_IDP_PORT'] ?? 9000);
const ISSUER = process.env['DEV_IDP_ISSUER'] ?? `http://${HOST}:${String(PORT)}`;
const CLIENT_ID = process.env['DEV_IDP_CLIENT_ID'] ?? 'windscreen-web';
const AUDIENCE = process.env['DEV_IDP_AUDIENCE'] ?? 'windscreen-api';
const REDIRECTS = (
  process.env['DEV_IDP_REDIRECTS'] ??
  'http://localhost:3000/auth/callback,http://127.0.0.1:3000/auth/callback'
)
  .split(',')
  .map((value) => value.trim());
/** Anyone who signs up with one of these emails becomes staff (the `admin` role). */
const ADMINS = (process.env['DEV_IDP_ADMINS'] ?? '')
  .split(',')
  .map((value) => value.trim().toLowerCase())
  .filter((value) => value !== '');
const STATE_FILE = resolve(process.env['DEV_IDP_STATE'] ?? '.dev-idp/state.json');
const ACCESS_TOKEN_SECONDS = 15 * 60;

interface User {
  readonly sub: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly passwordHash: string;
}
interface State {
  readonly privateJwk: JWK;
  readonly publicJwk: JWK;
  readonly users: User[];
}
interface AuthCode {
  readonly sub: string;
  readonly redirectUri: string;
  readonly challenge: string;
  readonly nonce: string;
  readonly expires: number;
}

const codes = new Map<string, AuthCode>();
const refreshTokens = new Map<string, string>();

async function loadState(): Promise<State> {
  try {
    return JSON.parse(await readFile(STATE_FILE, 'utf8')) as State;
  } catch {
    const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
    const kid = randomBytes(8).toString('hex');
    const state: State = {
      privateJwk: { ...(await exportJWK(privateKey)), kid, alg: 'ES256' },
      publicJwk: { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' },
      users: [],
    };
    await saveState(state);
    return state;
  }
}
async function saveState(state: State): Promise<void> {
  await mkdir(dirname(STATE_FILE), { recursive: true });
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2));
}

const state = await loadState();
const signingKey = await importJWK(state.privateJwk, 'ES256');
const kid = state.privateJwk.kid ?? '';

// ---------------------------------------------------------------- passwords

function hash(password: string): Promise<string> {
  const salt = randomBytes(16);
  return new Promise((done, fail) => {
    scrypt(password, salt, 32, { N: 2 ** 14, r: 8, p: 1 }, (error, key) => {
      if (error !== null) fail(error);
      else done(`${salt.toString('hex')}:${key.toString('hex')}`);
    });
  });
}
function verify(password: string, stored: string): Promise<boolean> {
  const [salt = '', key = ''] = stored.split(':');
  return new Promise((done, fail) => {
    scrypt(password, Buffer.from(salt, 'hex'), 32, { N: 2 ** 14, r: 8, p: 1 }, (error, derived) => {
      if (error !== null) fail(error);
      else done(timingSafeEqual(derived, Buffer.from(key, 'hex')));
    });
  });
}

// ------------------------------------------------------------------ tokens

const rolesFor = (user: User): string[] => (ADMINS.includes(user.email) ? ['admin'] : ['rider']);

async function issueTokens(user: User, nonce: string): Promise<Record<string, unknown>> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid } as const;
  const accessToken = await new SignJWT({
    app_metadata: { roles: rolesFor(user) },
    name: user.name,
    email: user.email,
  })
    .setProtectedHeader(header)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject(user.sub)
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TOKEN_SECONDS)
    .sign(signingKey);
  const idToken = await new SignJWT({
    name: user.name,
    email: user.email,
    phone_number: user.phone,
    ...(nonce === '' ? {} : { nonce }),
  })
    .setProtectedHeader(header)
    .setIssuer(ISSUER)
    .setAudience(CLIENT_ID)
    .setSubject(user.sub)
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TOKEN_SECONDS)
    .sign(signingKey);
  const refresh = randomBytes(32).toString('base64url');
  refreshTokens.set(refresh, user.sub);
  return {
    token_type: 'Bearer',
    access_token: accessToken,
    id_token: idToken,
    refresh_token: refresh,
    expires_in: ACCESS_TOKEN_SECONDS,
  };
}

// ---------------------------------------------------------------------- web

const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

function page(mode: 'signup' | 'signin', params: URLSearchParams, error = ''): string {
  const hidden = [...params.entries()]
    .filter(([key]) => key !== 'mode')
    .map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`)
    .join('');
  const other = new URLSearchParams(params);
  other.set('screen_hint', mode === 'signup' ? 'login' : 'signup');
  const field = (label: string, name: string, type = 'text', extra = ''): string =>
    `<label>${label}<input name="${name}" type="${type}" required ${extra}></label>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${mode === 'signup' ? 'Create an account' : 'Sign in'} (development)</title>
<style>
body{font:17px/1.5 system-ui,sans-serif;margin:0;background:#f6f7f5;color:#0d2538}
main{max-width:26rem;margin:0 auto;padding:2rem 1.25rem}
h1{font-size:2rem;line-height:1.1;margin:0 0 .5rem}
.dev{border:1px dashed #75858f;border-radius:4px;padding:.5rem .75rem;margin:0 0 1.5rem;font-size:.9rem}
label{display:block;margin:1rem 0 0;font-weight:600;font-size:.9rem}
input{display:block;width:100%;box-sizing:border-box;min-height:3rem;margin-top:.15rem;padding:.25rem 0;border:0;border-bottom:1px solid #75858f;background:transparent;font:inherit;font-size:1.2rem;outline-offset:4px}
button{margin-top:1.75rem;min-height:3rem;width:100%;border:0;border-radius:4px;background:#0d2538;color:#f6f7f5;font:inherit;font-weight:600;cursor:pointer}
.err{color:#b3261e;font-weight:600;margin-top:1rem}
a{color:inherit}
</style>
<main>
<h1>${mode === 'signup' ? 'Create your account' : 'Sign in'}</h1>
<p class="dev">Development sign-in. Not the real identity provider; do not use a real password.</p>
<form method="post" action="/authorize">${hidden}<input type="hidden" name="mode" value="${mode}">
${mode === 'signup' ? field('Full name', 'name', 'text', 'autocomplete="name"') : ''}
${field('Email', 'email', 'email', 'autocomplete="email"')}
${mode === 'signup' ? field('Mobile number', 'phone', 'tel', 'autocomplete="tel" placeholder="+1 473 ..."') : ''}
${field('Password', 'password', 'password', `autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" minlength="8"`)}
${error === '' ? '' : `<p class="err" role="alert">${escape(error)}</p>`}
<button>${mode === 'signup' ? 'Create account' : 'Sign in'}</button></form>
<p>${mode === 'signup' ? 'Already have an account?' : 'New here?'} <a href="/authorize?${escape(other.toString())}">${mode === 'signup' ? 'Sign in' : 'Create an account'}</a></p>
</main></html>`;
}

function send(res: ServerResponse, status: number, body: string, type: string): void {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy':
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' http: ; frame-ancestors 'none'",
  });
  res.end(body);
}
const json = (res: ServerResponse, status: number, value: unknown): void => {
  send(res, status, JSON.stringify(value), 'application/json');
};

async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 16_384) throw new Error('Body too large');
    chunks.push(chunk as Buffer);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

/** Checks the parts of an authorization request that decide where a code can be sent. */
function validRequest(params: URLSearchParams): string | null {
  if (params.get('response_type') !== 'code') return 'Only the code flow is supported';
  if (params.get('client_id') !== CLIENT_ID) return 'Unknown client';
  if (!REDIRECTS.includes(params.get('redirect_uri') ?? '')) return 'Redirect address not allowed';
  if (params.get('code_challenge_method') !== 'S256' || (params.get('code_challenge') ?? '') === '')
    return 'PKCE with S256 is required';
  return null;
}

const base64url = (bytes: Buffer): string => bytes.toString('base64url');

async function authorize(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const posted = req.method === 'POST';
  const params = posted ? await readForm(req) : url.searchParams;
  const problem = validRequest(params);
  if (problem !== null) {
    send(res, 400, escape(problem), 'text/plain');
    return;
  }
  const mode =
    (posted ? params.get('mode') : params.get('screen_hint')) === 'signup' ? 'signup' : 'signin';
  if (!posted) {
    send(res, 200, page(mode, params), 'text/html');
    return;
  }

  const email = (params.get('email') ?? '').trim().toLowerCase();
  const password = params.get('password') ?? '';
  let user = state.users.find((candidate) => candidate.email === email);
  let error = '';
  if (mode === 'signup') {
    const name = (params.get('name') ?? '').trim();
    if (name === '' || !email.includes('@') || password.length < 8) {
      error = 'Enter your name, a valid email and a password of at least 8 characters.';
    } else if (user !== undefined) {
      error = 'An account with that email already exists. Sign in instead.';
    } else {
      user = {
        sub: `dev|${randomBytes(9).toString('hex')}`,
        name,
        email,
        phone: (params.get('phone') ?? '').trim(),
        passwordHash: await hash(password),
      };
      state.users.push(user);
      await saveState(state);
    }
  } else if (user === undefined || !(await verify(password, user.passwordHash))) {
    // One message for both causes, so the form cannot be used to find out who has an account.
    error = 'That email and password do not match.';
    user = undefined;
  }
  if (error !== '' || user === undefined) {
    send(res, 200, page(mode, params, error), 'text/html');
    return;
  }

  const code = base64url(randomBytes(24));
  codes.set(code, {
    sub: user.sub,
    redirectUri: params.get('redirect_uri') ?? '',
    challenge: params.get('code_challenge') ?? '',
    nonce: params.get('nonce') ?? '',
    expires: Date.now() + 60_000,
  });
  const back = new URL(params.get('redirect_uri') ?? '');
  back.searchParams.set('code', code);
  const stateParam = params.get('state');
  if (stateParam !== null) back.searchParams.set('state', stateParam);
  res.writeHead(302, { location: back.toString(), 'cache-control': 'no-store' });
  res.end();
}

async function token(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const form = await readForm(req);
  const grant = form.get('grant_type');
  if (grant === 'authorization_code') {
    const entry = codes.get(form.get('code') ?? '');
    codes.delete(form.get('code') ?? ''); // single use, even when the request then fails
    const verifier = form.get('code_verifier') ?? '';
    const user = state.users.find((candidate) => candidate.sub === entry?.sub);
    if (
      entry === undefined ||
      user === undefined ||
      entry.expires < Date.now() ||
      entry.redirectUri !== form.get('redirect_uri') ||
      base64url(createHash('sha256').update(verifier).digest()) !== entry.challenge
    ) {
      json(res, 400, { error: 'invalid_grant' });
      return;
    }
    json(res, 200, await issueTokens(user, entry.nonce));
    return;
  }
  if (grant === 'refresh_token') {
    const old = form.get('refresh_token') ?? '';
    const sub = refreshTokens.get(old);
    refreshTokens.delete(old); // rotation: each refresh token works once
    const user = state.users.find((candidate) => candidate.sub === sub);
    if (user === undefined) {
      json(res, 400, { error: 'invalid_grant' });
      return;
    }
    json(res, 200, await issueTokens(user, ''));
    return;
  }
  json(res, 400, { error: 'unsupported_grant_type' });
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', ISSUER);
  const route = `${req.method ?? 'GET'} ${url.pathname}`;
  const run = async (): Promise<void> => {
    switch (route) {
      case 'GET /.well-known/openid-configuration':
        json(res, 200, {
          issuer: ISSUER,
          authorization_endpoint: `${ISSUER}/authorize`,
          token_endpoint: `${ISSUER}/token`,
          jwks_uri: `${ISSUER}/jwks.json`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['ES256'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'],
          scopes_supported: ['openid', 'profile', 'email', 'phone'],
        });
        return;
      case 'GET /jwks.json':
        json(res, 200, { keys: [state.publicJwk] });
        return;
      case 'GET /authorize':
      case 'POST /authorize':
        await authorize(req, res, url);
        return;
      case 'POST /token':
        await token(req, res);
        return;
      default:
        send(res, 404, 'Not found', 'text/plain');
    }
  };
  run().catch((error: unknown) => {
    process.stderr.write(`dev-idp: ${error instanceof Error ? error.message : 'error'}\n`);
    if (!res.headersSent) send(res, 500, 'Something went wrong', 'text/plain');
  });
});

server.listen(PORT, HOST, () => {
  process.stdout.write(
    `Development identity provider at ${ISSUER}\n  client ${CLIENT_ID}, audience ${AUDIENCE}\n  staff emails: ${ADMINS.join(', ') === '' ? '(none; set DEV_IDP_ADMINS)' : ADMINS.join(', ')}\n`,
  );
});
