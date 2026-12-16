import { NextResponse, type NextRequest } from 'next/server';
import { currentSession, writeSession } from '@/server/session';

/**
 * The browser talks to the API only through here. We add the bearer token from the session cookie,
 * so no script on the page ever sees one (RFC 10017, BFF proxy). Writes must come from this site.
 */
const FORWARD = ['content-type', 'accept', 'idempotency-key'] as const;
/** Path segments arrive decoded. Letters, digits and a few marks are allowed; the rest is re-encoded below. */
const SAFE_SEGMENT = /^[A-Za-z0-9_\-.:~|@]{1,200}$/;

async function proxy(
  request: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await ctx.params;
  if (path.some((part) => !SAFE_SEGMENT.test(part) || part === '..' || part === '.')) {
    return NextResponse.json({ title: 'Not found' }, { status: 404 });
  }

  const joined = path.map(encodeURIComponent).join('/');
  const current = await currentSession(request);
  if (!['GET', 'HEAD'].includes(request.method)) {
    // Same-site requests only. Without a configured site, fall back to the request's own host.
    const origin = request.headers.get('origin');
    const expected = current?.config.appOrigin ?? request.nextUrl.origin;
    if (origin !== expected) return NextResponse.json({ title: 'Not allowed' }, { status: 403 });
  }

  const apiUrl = current?.config.apiUrl ?? process.env['API_URL'] ?? 'http://127.0.0.1:8080';
  const headers = new Headers();
  for (const name of FORWARD) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  if (current?.session != null)
    headers.set('authorization', `Bearer ${current.session.accessToken}`);
  // The API rate-limits by client address, so pass the real one along (set TRUST_PROXY_HOPS=1 there).
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded !== null) headers.set('x-forwarded-for', forwarded);

  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl}/v1/${joined}${request.nextUrl.search}`, {
      method: request.method,
      headers,
      ...(['GET', 'HEAD'].includes(request.method) ? {} : { body: await request.arrayBuffer() }),
      signal: AbortSignal.timeout(15_000),
      redirect: 'manual',
    });
  } catch {
    return NextResponse.json(
      { type: 'about:blank', title: 'The service is not reachable right now', status: 502 },
      { status: 502 },
    );
  }

  const response = new NextResponse(upstream.body, { status: upstream.status });
  for (const name of [
    'content-type',
    'content-disposition',
    'retry-after',
    'x-content-type-options',
    'content-security-policy',
  ]) {
    const value = upstream.headers.get(name);
    if (value !== null) response.headers.set(name, value);
  }
  response.headers.set('cache-control', 'no-store');
  if (current?.renewed != null) {
    writeSession(response, current.config, current.renewed.session, current.renewed.refreshToken);
  }
  return response;
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE };
