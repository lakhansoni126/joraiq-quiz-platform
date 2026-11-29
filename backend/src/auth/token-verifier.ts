import { Injectable, Logger } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, JWTVerifyGetKey } from 'jose';

/** Turns a bearer token into a user id, or null if the token is not valid. */
export abstract class TokenVerifier {
  abstract verify(token: string): Promise<string | null>;
}

/**
 * Validates the Supabase access token by asking Supabase Auth for the user.
 * One network round-trip per call, but it also rejects tokens of users who
 * signed out or were deleted. Used as the fallback by LocalJwtVerifier.
 */
@Injectable()
export class SupabaseTokenVerifier extends TokenVerifier {
  constructor(private readonly supabase: SupabaseClient) {
    super();
  }

  async verify(token: string): Promise<string | null> {
    const { data, error } = await this.supabase.auth.getUser(token);
    if (error || !data.user) return null;
    return data.user.id;
  }
}

export interface LocalJwtOptions {
  /** e.g. https://xyz.supabase.co, used for the issuer and the JWKS URL */
  supabaseUrl: string;
  /** Legacy HS256 secret (Project Settings -> API -> JWT secret). Optional. */
  jwtSecret?: string;
  /** Used when the token cannot be verified locally (e.g. HS256 without a secret). */
  fallback?: TokenVerifier;
  /** Overrides the JWKS lookup, for tests. */
  jwks?: JWTVerifyGetKey;
}

/**
 * Verifies Supabase access tokens locally, without a network call per request:
 * - asymmetric keys (ES256 / RS256): checked against the project's JWKS,
 *   which jose downloads once and caches;
 * - HS256: checked with the JWT secret, if one is configured.
 * Anything it cannot check locally goes to the fallback verifier.
 *
 * Trade-off: a token stays valid until it expires (1 hour by default) even if
 * the user signs out. That is the usual JWT trade-off and is acceptable here.
 */
export class LocalJwtVerifier extends TokenVerifier {
  private readonly logger = new Logger(LocalJwtVerifier.name);
  private readonly issuer: string;
  private readonly secret?: Uint8Array;
  private readonly jwks: JWTVerifyGetKey;

  constructor(private readonly options: LocalJwtOptions) {
    super();
    this.issuer = `${options.supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
    this.secret = options.jwtSecret ? new TextEncoder().encode(options.jwtSecret) : undefined;
    this.jwks = options.jwks ?? createRemoteJWKSet(new URL(`${this.issuer}/.well-known/jwks.json`));
  }

  async verify(token: string): Promise<string | null> {
    let alg: string | undefined;
    try {
      alg = decodeProtectedHeader(token).alg;
    } catch {
      return null; // not a JWT at all
    }

    const checks = { issuer: this.issuer, audience: 'authenticated' };
    try {
      if (alg === 'HS256') {
        if (!this.secret) return this.fallback(token);
        const { payload } = await jwtVerify(token, this.secret, { ...checks, algorithms: ['HS256'] });
        return payload.sub ?? null;
      }
      const { payload } = await jwtVerify(token, this.jwks, { ...checks, algorithms: ['ES256', 'RS256'] });
      return payload.sub ?? null;
    } catch (error: any) {
      // JWKS unreachable or no matching key: let Supabase Auth decide instead of locking users out
      if (error?.code === 'ERR_JWKS_TIMEOUT' || error?.code === 'ERR_JWKS_NO_MATCHING_KEY') {
        this.logger.warn(`Local JWT check unavailable (${error.code}), using fallback`);
        return this.fallback(token);
      }
      return null; // bad signature, expired, wrong issuer or audience
    }
  }

  private fallback(token: string): Promise<string | null> {
    return this.options.fallback ? this.options.fallback.verify(token) : Promise.resolve(null);
  }
}
