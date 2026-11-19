import { UserType } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { inject } from '../core/di';
import { JwtService } from '../core/jwt';
import { config } from '../config';
import { setActorId } from '../http/context';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '../http/exceptions';
import { t } from '../i18n/translate';
import type { CheckOwnershipMeta, JwtPayload, RequestUser } from '../common/authz/types';
import { ipAllowed } from '../common/authz/ip-allowlist.util';
import { OwnershipResolverRegistry } from '../common/authz/ownership.registry';
import { AuthSessionService } from '../modules/auth/services/auth-session.service';
import { STEP_UP_COOKIE } from '../modules/auth/decorators/step-up.decorator';
import { type PurposeTokenPayload, TokenPurpose } from '../modules/auth/auth-token.constants';
import { FeatureFlagsService } from '../modules/feature-flags/feature-flags.service';

/**
 * Authorization of a route — what the NestJS controllers declared with
 * decorators, as plain options:
 *   @Public()                      → public: true (on the route definition)
 *   @RequirePermissions(...p)      → permissions: [...p]   (all required)
 *   @RequireAnyPermission(...p)    → anyPermission: [...p]
 *   @Authenticated()               → authenticated: true
 *   @CheckOwnership(meta)          → ownership: meta  (param defaults to 'id')
 *   @StepUp()                      → stepUp: true
 *   @AllowedWhilePasswordChange()  → allowedWhilePasswordChange: true
 *   @RequireFeature(key)           → feature: key
 * A protected route with none of permissions/anyPermission/authenticated is
 * refused (deny by default), as before.
 */
export interface RouteAccess {
  permissions?: string[];
  anyPermission?: string[];
  authenticated?: boolean;
  ownership?: CheckOwnershipMeta;
  stepUp?: boolean;
  allowedWhilePasswordChange?: boolean;
  feature?: string;
}

/** What passport-jwt's AuthGuard threw on a missing or unverifiable token. */
class PassportUnauthorizedException extends HttpException {
  constructor() {
    super({ message: 'Unauthorized', statusCode: 401 }, 401);
    this.name = 'UnauthorizedException';
  }
}

/** passport-jwt's ExtractJwt.fromAuthHeaderAsBearerToken(). */
function bearerToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const match = /^\s*(\S+)\s+(\S+)\s*$/.exec(header);
  if (!match || match[1].toLowerCase() !== 'bearer') return null;
  return match[2];
}

/** JwtAuthGuard + JwtStrategy.validate. */
async function authenticate(req: NextRequest): Promise<RequestUser> {
  const token = bearerToken(req);
  if (!token) throw new PassportUnauthorizedException();
  let payload: JwtPayload & { purpose?: string };
  try {
    payload = inject(JwtService).verify(token, {
      secret: config.getOrThrow<string>('jwt.secret'),
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  } catch {
    throw new PassportUnauthorizedException();
  }
  if (payload.purpose) throw new UnauthorizedException('Invalid token');
  const user = await inject(AuthSessionService).resolveAuthenticatedUser(payload);
  setActorId(user.id);
  return user;
}

export interface GuardInput {
  req: NextRequest;
  isPublic: boolean;
  access: RouteAccess;
  ip: string;
  params: Record<string, string | string[]>;
}

/**
 * Runs the backend's global guards in their registration order (read from the
 * NestJS app): JwtAuth → MustChangePassword → SystemIpAllowlist → StepUp →
 * Permissions → Ownership → Feature. (The throttler ran first; see route.ts.)
 */
export async function runGuards({
  req,
  isPublic,
  access,
  ip,
  params,
}: GuardInput): Promise<RequestUser | undefined> {
  // JwtAuthGuard: public routes never look at the token.
  const user = isPublic ? undefined : await authenticate(req);

  // MustChangePasswordGuard
  if (!isPublic && user?.mustChangePassword && !access.allowedWhilePasswordChange) {
    throw new ForbiddenException(
      'You must change your initial password before using the rest of the API'
    );
  }

  // SystemIpAllowlistGuard
  const allowlist = config.get<string[]>('security.systemAdminIpAllowlist', []);
  if (allowlist && allowlist.length > 0 && user && user.type === UserType.SYSTEM) {
    if (!ipAllowed(ip, allowlist)) {
      throw new ForbiddenException(
        t('auth.ipAllowlist.denied', 'Your network is not permitted for this account'),
        'IP_NOT_ALLOWED'
      );
    }
  }

  // StepUpGuard
  if (access.stepUp) {
    const stepUpRequired = () =>
      new ForbiddenException(
        t('auth.stepUp.required', 'This action requires re-authentication'),
        'STEP_UP_REQUIRED'
      );
    const token = req.cookies.get(STEP_UP_COOKIE)?.value;
    if (!user || !token) throw stepUpRequired();
    let payload: PurposeTokenPayload;
    try {
      payload = inject(JwtService).verify<PurposeTokenPayload>(token);
    } catch {
      throw stepUpRequired();
    }
    if (payload.purpose !== TokenPurpose.STEP_UP || payload.sub !== user.id) {
      throw stepUpRequired();
    }
  }

  // PermissionsGuard
  if (!isPublic) {
    if (!user) throw new UnauthorizedException('Authentication required');
    const all = access.permissions;
    const any = access.anyPermission;
    if (all && all.length > 0) {
      const missing = all.filter(p => !user.permissions.includes(p));
      if (missing.length > 0) {
        throw new ForbiddenException(`Missing required permissions: ${missing.join(', ')}`);
      }
    } else if (any && any.length > 0) {
      if (!any.some(p => user.permissions.includes(p))) {
        throw new ForbiddenException(`Requires one of: ${any.join(', ')}`);
      }
    } else if (!access.authenticated) {
      throw new ForbiddenException(
        'This route declares no authorization metadata; deny-by-default applies'
      );
    }
  }

  // OwnershipGuard
  if (access.ownership) {
    if (!user) throw new UnauthorizedException('Authentication required');
    const paramName = access.ownership.param ?? 'id';
    const raw = params[paramName];
    const id = Array.isArray(raw) ? raw.join('/') : raw;
    if (!id) {
      throw new BadRequestException(`Route param "${paramName}" is required for ownership check`);
    }
    const resolver = inject(OwnershipResolverRegistry).get(access.ownership.resource);
    if (!resolver) {
      throw new InternalServerErrorException(
        `No ownership resolver registered for resource "${access.ownership.resource}"`
      );
    }
    const owner = await resolver(id);
    if (!owner) throw new NotFoundException('Resource not found');
    if (owner.ownerAccountId !== user.id)
      throw new ForbiddenException('You do not own this resource');
  }

  // FeatureGuard
  if (access.feature) {
    if (!user)
      throw new UnauthorizedException(t('common.auth.required', 'Authentication required'));
    const enabled = await inject(FeatureFlagsService).isEnabled(user.id, access.feature);
    if (!enabled) {
      throw new ForbiddenException(
        t('featureFlags.disabled', 'This feature is not available for your account')
      );
    }
  }

  return user;
}
