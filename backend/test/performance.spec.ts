import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { LocalJwtVerifier, TokenVerifier } from '../src/auth/token-verifier';
import { TtlCache } from '../src/common/ttl-cache';

describe('TtlCache', () => {
  it('expires entries after the TTL', () => {
    let now = 1000;
    const cache = new TtlCache<string>(100, 10, () => now);
    cache.set('a', 'x');
    expect(cache.get('a')).toBe('x');
    now += 101;
    expect(cache.get('a')).toBeUndefined();
  });

  it('evicts the least recently used entry when full', () => {
    const cache = new TtlCache<number>(60_000, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); // a is now more recent than b
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
    expect(cache.size).toBe(2);
  });
});

describe('LocalJwtVerifier', () => {
  const supabaseUrl = 'https://demo.supabase.co';
  const issuer = `${supabaseUrl}/auth/v1`;
  const secret = 'test-secret-that-is-at-least-32-characters-long';
  const userId = '11111111-1111-4111-8111-111111111111';

  class CountingFallback extends TokenVerifier {
    calls = 0;
    async verify() {
      this.calls++;
      return 'from-fallback';
    }
  }

  const hs256 = (claims: { iss?: string; aud?: string; exp?: string } = {}, key = secret) =>
    new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(claims.iss ?? issuer)
      .setAudience(claims.aud ?? 'authenticated')
      .setIssuedAt()
      .setExpirationTime(claims.exp ?? '1h')
      .sign(new TextEncoder().encode(key));

  it('accepts a valid HS256 token without calling Supabase', async () => {
    const fallback = new CountingFallback();
    const verifier = new LocalJwtVerifier({ supabaseUrl, jwtSecret: secret, fallback });
    expect(await verifier.verify(await hs256())).toBe(userId);
    expect(fallback.calls).toBe(0);
  });

  it('rejects a wrong signature, wrong audience, wrong issuer and an expired token', async () => {
    const verifier = new LocalJwtVerifier({ supabaseUrl, jwtSecret: secret });
    expect(await verifier.verify(await hs256({}, 'another-secret-that-is-also-32-chars-long'))).toBeNull();
    expect(await verifier.verify(await hs256({ aud: 'anon' }))).toBeNull();
    expect(await verifier.verify(await hs256({ iss: 'https://evil.example/auth/v1' }))).toBeNull();
    expect(await verifier.verify(await hs256({ exp: '-1m' }))).toBeNull();
    expect(await verifier.verify('not-a-jwt')).toBeNull();
  });

  it('falls back to Supabase Auth for HS256 when no secret is configured', async () => {
    const fallback = new CountingFallback();
    const verifier = new LocalJwtVerifier({ supabaseUrl, fallback });
    expect(await verifier.verify(await hs256())).toBe('from-fallback');
    expect(fallback.calls).toBe(1);
  });

  it('accepts ES256 tokens signed by a key from the JWKS', async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256' };
    const fallback = new CountingFallback();
    const verifier = new LocalJwtVerifier({ supabaseUrl, fallback, jwks: createLocalJWKSet({ keys: [jwk] }) });

    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setSubject(userId)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setExpirationTime('1h')
      .sign(privateKey);

    expect(await verifier.verify(token)).toBe(userId);
    expect(fallback.calls).toBe(0);
  });
});
