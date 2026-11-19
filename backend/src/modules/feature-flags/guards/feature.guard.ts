import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRE_FEATURE_KEY } from '../decorators/require-feature.decorator';
import {
  ForbiddenException,
  UnauthorizedException,
} from '../../../common/exceptions/custom-exceptions';
import { RequestUser } from '../../../common/authz/types';
import { FeatureFlagsService } from '../feature-flags.service';
import { t } from '../../../common/i18n/translate.util';

/**
 * Enforces `@RequireFeature(key)`. Globally registered (see FeatureFlagsModule)
 * so it is a no-op on any route that does not declare the decorator.
 *
 * Runs after JwtAuthGuard/PermissionsGuard, so `request.user` is already
 * resolved. Feature gating is separate from RBAC: a caller may hold the
 * permission yet still be blocked because the feature is not enabled for them.
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly featureFlags: FeatureFlagsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<string | undefined>(REQUIRE_FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!key) return true;

    const request = context.switchToHttp().getRequest<{ user?: RequestUser }>();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException(t('common.auth.required', 'Authentication required'));
    }

    const enabled = await this.featureFlags.isEnabled(user.id, key);
    if (!enabled) {
      throw new ForbiddenException(
        t('featureFlags.disabled', 'This feature is not available for your account'),
      );
    }
    return true;
  }
}
