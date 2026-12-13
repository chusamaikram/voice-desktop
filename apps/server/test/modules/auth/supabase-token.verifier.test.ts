import { beforeAll, describe, expect, it } from 'vitest';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { createSupabaseTokenVerifier } from '../../../src/modules/auth/supabase-token.verifier.js';
import type { TokenVerifier } from '../../../src/modules/auth/auth.types.js';
import { ALICE } from '../../helpers/fakes.js';

const URL_ = 'https://proj.supabase.test';
const ISS = `${URL_}/auth/v1`;
let privateKey: CryptoKey;
let otherKey: CryptoKey;
let verify: TokenVerifier;
let authServerCalls: string[] = [];

beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('ES256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256' };
  verify = createSupabaseTokenVerifier({
    supabaseUrl: `${URL_}/`,
    apiKey: 'server-key',
    jwks: createLocalJWKSet({ keys: [jwk] }),
    fetchImpl: async (url, init) => {
      authServerCalls.push(String(url));
      const auth = new Headers(init?.headers).get('authorization');
      if (auth === 'Bearer legacy-good' || auth?.endsWith('.legacy')) {
        return Response.json({ id: ALICE, email: 'a@example.test', app_metadata: {} });
      }
      return new Response('{}', { status: 401 });
    },
  });
});

async function sign(
  claims: JWTPayload,
  opts: { key?: CryptoKey; exp?: string; iss?: string } = {},
) {
  return new SignJWT({ aud: 'authenticated', email: 'a@example.test', ...claims })
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject(ALICE)
    .setIssuer(opts.iss ?? ISS)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '1h')
    .sign(opts.key ?? privateKey);
}

describe('Supabase token verifier', () => {
  it('accepts a valid token and reads the user', async () => {
    expect(await verify(await sign({}))).toEqual({
      sub: ALICE,
      email: 'a@example.test',
      role: 'user',
    });
  });

  it('takes admin only from app_metadata, never user_metadata', async () => {
    expect((await verify(await sign({ app_metadata: { role: 'admin' } })))?.role).toBe('admin');
    expect((await verify(await sign({ user_metadata: { role: 'admin' } })))?.role).toBe('user');
    expect((await verify(await sign({ role: 'admin' })))?.role).toBe('user');
  });

  it('rejects expired, wrong-issuer, wrong-audience and foreign-key tokens', async () => {
    expect(await verify(await sign({}, { exp: '-1m' }))).toBeNull();
    expect(await verify(await sign({}, { iss: 'https://evil.test/auth/v1' }))).toBeNull();
    expect(await verify(await sign({ aud: 'anon' }))).toBeNull();
    expect(await verify(await sign({}, { key: otherKey }))).toBeNull();
  });

  it('rejects garbage and unsigned tokens', async () => {
    expect(await verify('not-a-jwt')).toBeNull();
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: ALICE, aud: 'authenticated', iss: ISS, exp: 9e9 }),
    ).toString('base64url')}.`;
    expect(await verify(none)).toBeNull();
  });

  it('rejects a non-uuid subject', async () => {
    const t = await new SignJWT({ aud: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setSubject('../admin')
      .setIssuer(ISS)
      .setExpirationTime('1h')
      .sign(privateKey);
    expect(await verify(t)).toBeNull();
  });

  it('checks legacy HS256 tokens with Supabase Auth instead of a local secret', async () => {
    authServerCalls = [];
    const header = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
    const good = `${header}.e30.legacy`;
    const bad = `${header}.e30.wrong`;
    expect((await verify(good))?.sub).toBe(ALICE);
    expect(await verify(bad)).toBeNull();
    expect(authServerCalls).toEqual([`${ISS}/user`, `${ISS}/user`]);
  });
});
