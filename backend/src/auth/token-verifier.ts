import { Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';

/** Turns a bearer token into a user id, or null if the token is not valid. */
export abstract class TokenVerifier {
  abstract verify(token: string): Promise<string | null>;
}

/**
 * Validates the Supabase access token by asking Supabase Auth for the user.
 * This also rejects tokens of users who signed out or were deleted.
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
