import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ForbiddenException } from '../../../common/exceptions/custom-exceptions';
import { RequestUser } from '../../../common/authz/types';
import { t } from '../../../common/i18n/translate.util';
import { STEP_UP_COOKIE, STEP_UP_KEY } from '../decorators/step-up.decorator';
import { PurposeTokenPayload, TokenPurpose } from '../auth-token.constants';

interface StepUpRequest {
  user?: RequestUser;
  cookies?: Record<string, string>;
}

/**
 * Enforces recent re-authentication on routes marked with `@StepUp()`.
 *
 * The caller must present a valid, unexpired step-up token (a purpose-scoped
 * JWT in the `stepup` cookie, bound to their user id) obtained from
 * `POST /auth/step-up`. Failures raise 403 with a machine-readable
 * `STEP_UP_REQUIRED` code so the frontend can prompt for re-auth and retry.
 *
 * Order: runs after JwtAuthGuard (request.user populated). Routes without the
 * decorator pass straight through.
 */
@Injectable()
export class StepUpGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean>(STEP_UP_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const request = context.switchToHttp().getRequest<StepUpRequest>();
    const user = request.user;
    const token = request.cookies?.[STEP_UP_COOKIE];
    if (!user || !token) throw this.stepUpRequired();

    let payload: PurposeTokenPayload;
    try {
      payload = this.jwtService.verify<PurposeTokenPayload>(token);
    } catch {
      throw this.stepUpRequired();
    }
    if (payload.purpose !== TokenPurpose.STEP_UP || payload.sub !== user.id) {
      throw this.stepUpRequired();
    }
    return true;
  }

  private stepUpRequired(): ForbiddenException {
    return new ForbiddenException(
      t('auth.stepUp.required', 'This action requires re-authentication'),
      'STEP_UP_REQUIRED',
    );
  }
}
