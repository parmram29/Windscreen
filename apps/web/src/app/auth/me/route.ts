import { connection, NextResponse, type NextRequest } from 'next/server';
import { currentSession, writeSession } from '@/server/session';

/** Who is signed in, for the page to show. Never includes a token. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  // Depends on the visitor's cookies, so it must never be rendered ahead of time.
  await connection();
  const current = await currentSession(request);
  const response = NextResponse.json(
    current?.session == null
      ? { configured: current !== null, signedIn: false }
      : {
          configured: true,
          signedIn: true,
          user: {
            name: current.session.name,
            email: current.session.email,
            roles: current.session.roles,
          },
        },
  );
  response.headers.set('cache-control', 'no-store');
  if (current?.renewed != null) {
    writeSession(response, current.config, current.renewed.session, current.renewed.refreshToken);
  }
  return response;
}
