import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthSessionService } from '../services/auth-session.service';
import { JwtPayload, RequestUser } from '../../../common/authz/types';
import { UnauthorizedException } from '../../../common/exceptions/custom-exceptions';
import { setActorId } from '../../../common/context/request-context.als';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly authSessionService: AuthSessionService,
  ) {
    const secret = configService.get<string>('jwt.secret');
    if (!secret) {
      throw new Error('jwt.secret is not configured');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
      // Pinned: a token claiming any other algorithm is refused.
      algorithms: ['HS256'],
    });
  }

  /**
   * Whatever this returns becomes `request.user`. The flat shape
   * (roles[], permissions[]) is the contract PermissionsGuard reads.
   */
  async validate(payload: JwtPayload & { purpose?: string }): Promise<RequestUser> {
    // Purpose-bearing tokens (MFA challenge, step-up) are not session tokens and
    // must never authenticate a request even though they share the signing key.
    if (payload.purpose) {
      throw new UnauthorizedException('Invalid token');
    }
    const user = await this.authSessionService.resolveAuthenticatedUser(payload);
    // Publish the actor on the request's ALS store so the createdBy/updatedBy/
    // deletedBy stamps resolve without every service threading an id through.
    setActorId(user.id);
    return user;
  }
}
