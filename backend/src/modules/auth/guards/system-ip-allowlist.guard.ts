import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserType } from '@prisma/client';
import { ForbiddenException } from '../../../common/exceptions/custom-exceptions';
import { RequestUser } from '../../../common/authz/types';
import { ipAllowed } from '../../../common/authz/ip-allowlist.util';
import { t } from '../../../common/i18n/translate.util';

/**
 * Optional network fence for SYSTEM (platform operator) sessions. When
 * `SYSTEM_ADMIN_IP_ALLOWLIST` is configured, a SYSTEM user may only call the API
 * from a listed address/CIDR — a defence-in-depth control for the control plane.
 * Empty allowlist (the default) is a no-op; MEMBER users are never affected.
 *
 * Requires Express `trust proxy` to be set correctly so `req.ip` is the real
 * client address behind a reverse proxy.
 */
@Injectable()
export class SystemIpAllowlistGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const allowlist = this.config.get<string[]>('security.systemAdminIpAllowlist', []);
    if (!allowlist || allowlist.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: RequestUser; ip?: string }>();
    const user = request.user;
    if (!user || user.type !== UserType.SYSTEM) return true;

    if (!ipAllowed(request.ip, allowlist)) {
      throw new ForbiddenException(
        t('auth.ipAllowlist.denied', 'Your network is not permitted for this account'),
        'IP_NOT_ALLOWED',
      );
    }
    return true;
  }
}
