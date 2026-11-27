import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { QuizRepository } from '../db/quiz.repository';
import { Profile, Role } from '../domain/types';
import { TokenVerifier } from './token-verifier';

const ROLES_KEY = 'roles';
const PUBLIC_KEY = 'public';

/** Restricts a route (or controller) to the given roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Skips authentication (health check). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

/** Injects the authenticated user's profile. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): Profile => {
  return ctx.switchToHttp().getRequest().user;
});

/**
 * Global guard: every route needs a valid Supabase access token, and the
 * user must have a profile. If the route declares @Roles, the role must match.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
    private readonly repo: QuizRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers['authorization'];
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) throw new UnauthorizedException('Missing bearer token');

    const userId = await this.verifier.verify(token);
    if (!userId) throw new UnauthorizedException('Invalid or expired token');

    const profile = await this.repo.getProfile(userId);
    if (!profile) throw new ForbiddenException('No profile found for this user');
    request.user = profile;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(profile.role)) {
      throw new ForbiddenException(`This action requires the ${roles.join(' or ')} role`);
    }
    return true;
  }
}
