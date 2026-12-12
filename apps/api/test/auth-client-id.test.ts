import Fastify from 'fastify';
import { createLocalJWKSet } from 'jose';
import { describe, expect, it } from 'vitest';
import { authPlugin } from '../src/http/plugins/auth.ts';
import { AUDIENCE, createTestTokens, ISSUER } from './harness.ts';

/** Amazon Cognito access tokens carry the app client in `client_id` and have no `aud` (ADR 0011). */
describe('audience in client_id', () => {
  async function build() {
    const tokens = await createTestTokens();
    const app = Fastify();
    await app.register(authPlugin, {
      getKey: createLocalJWKSet(tokens.jwks),
      issuer: ISSUER,
      audience: AUDIENCE,
      audienceClaim: 'client_id',
      rolesClaim: 'app_metadata.roles',
    });
    app.get('/me', async (request) => (await app.authenticate(request)).userId);
    return { app, tokens };
  }

  // The harness signs a JWT with `aud`; to mimic Cognito we need one without it.
  async function cognitoToken(
    tokens: Awaited<ReturnType<typeof createTestTokens>>,
    clientId: string,
  ) {
    return tokens.signRaw({ sub: 'u1', client_id: clientId }, false);
  }

  it('accepts a token whose client_id is ours and which has no aud', async () => {
    const { app, tokens } = await build();
    const token = await cognitoToken(tokens, AUDIENCE);
    const res = await app.inject({ url: '/me', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('u1');
  });

  it('refuses a token minted for another app client', async () => {
    const { app, tokens } = await build();
    const token = await cognitoToken(tokens, 'someone-elses-client');
    const res = await app.inject({ url: '/me', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(401);
  });

  it('refuses a token with no client_id even if it has the right aud', async () => {
    const { app, tokens } = await build();
    const token = await tokens.sign({ sub: 'u1' });
    const res = await app.inject({ url: '/me', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(401);
  });
});
