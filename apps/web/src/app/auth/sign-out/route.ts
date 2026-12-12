import { NextResponse, type NextRequest } from 'next/server';
import { authConfig } from '@/server/config';
import { clearSession } from '@/server/session';

/** Ends the session here and, when the provider has a logout address, there too. POST only. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const config = authConfig();
  if (config === null) return NextResponse.redirect(new URL('/', request.url), 303);
  // A cross-site form must not be able to sign someone out.
  if (request.headers.get('origin') !== config.appOrigin) {
    return NextResponse.json({ title: 'Not allowed' }, { status: 403 });
  }
  const home = `${config.appOrigin}/`;
  const target =
    config.logoutUrl === null
      ? home
      : config.logoutUrl
          .replace('{clientId}', encodeURIComponent(config.clientId))
          .replace('{returnTo}', encodeURIComponent(home));
  const response = NextResponse.redirect(target, 303);
  clearSession(response, config);
  return response;
}
