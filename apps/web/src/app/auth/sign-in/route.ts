import { NextResponse, type NextRequest } from 'next/server';
import { authConfig } from '@/server/config';
import { startAuthorization } from '@/server/oidc';
import { safeReturnTo, writeFlow } from '@/server/session';

/** Starts sign-in or sign-up: sends the browser to the identity provider with a PKCE challenge. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const config = authConfig();
  if (config === null)
    return NextResponse.redirect(new URL('/account?auth=unavailable', request.url));

  const params = request.nextUrl.searchParams;
  const returnTo = safeReturnTo(params.get('returnTo'));
  try {
    const start = await startAuthorization(config, { signUp: params.get('mode') === 'signup' });
    const response = NextResponse.redirect(start.url);
    writeFlow(response, config, { ...start.flow, returnTo });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch {
    return NextResponse.redirect(new URL('/account?auth=unreachable', config.appOrigin));
  }
}
