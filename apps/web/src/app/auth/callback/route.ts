import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { authConfig } from '@/server/config';
import { exchangeCode, verifyIdToken } from '@/server/oidc';
import { clearSession, readFlow, safeReturnTo, sessionFrom, writeSession } from '@/server/session';

const same = (a: string, b: string): boolean => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The provider sends the browser back here with a one-time code. Trade it for tokens, keep them. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const config = authConfig();
  if (config === null)
    return NextResponse.redirect(new URL('/account?auth=unavailable', request.url));
  const fail = (reason: string): NextResponse => {
    const response = NextResponse.redirect(new URL(`/account?auth=${reason}`, config.appOrigin));
    clearSession(response, config);
    return response;
  };

  const params = request.nextUrl.searchParams;
  if (params.get('error') !== null) return fail('declined');
  const flow = readFlow(request, config);
  const code = params.get('code');
  const state = params.get('state');
  // The state must match the one set when sign-in began, or the response is not for this browser.
  if (flow === null || code === null || state === null || !same(state, flow.state))
    return fail('expired');

  try {
    const tokens = await exchangeCode(config, code, flow.verifier);
    const identity =
      tokens.idToken === null ? {} : await verifyIdToken(config, tokens.idToken, flow.nonce);
    const response = NextResponse.redirect(new URL(safeReturnTo(flow.returnTo), config.appOrigin));
    writeSession(response, config, sessionFrom(config, tokens, identity), tokens.refreshToken);
    response.cookies.set(`${config.secureCookies ? '__Host-' : ''}ws_flow`, '', {
      path: '/',
      maxAge: 0,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch {
    return fail('failed');
  }
}
