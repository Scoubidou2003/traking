import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DurationSpec } from '../../config/configuration';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthSupportService } from './services/auth-support.service';
import { RbacCacheService } from './services/rbac-cache.service';
import { AuthSessionService } from './services/auth-session.service';
import { OtpLoginService } from './services/otp-login.service';
import { RegistrationService } from './services/registration.service';
import { PasswordService } from './services/password.service';
import { MfaService } from './services/mfa.service';
import { LocalStrategy } from './strategies/local.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { MustChangePasswordGuard } from './guards/must-change-password.guard';
import { StepUpGuard } from './guards/step-up.guard';
import { SystemIpAllowlistGuard } from './guards/system-ip-allowlist.guard';
import { LoggerService } from '../../common/logging/logger.service';
import { EmailModule } from '../email/email.module';

/**
 * AuthModule registers two APP_GUARDs:
 *   1. JwtAuthGuard  — authenticates the bearer token, populates request.user
 *   2. MustChangePasswordGuard — enforces the admin first-sign-in lockout
 *
 * These are registered AHEAD of AuthzModule's guards (PermissionsGuard,
 * OwnershipGuard) via the import order in app.module.ts.
 *
 * The former monolithic AuthService is split into four cohesive services
 * (session / otp / registration / password) sharing AuthSupportService.
 */
@Module({
  imports: [
    EmailModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('jwt.secret'),
        signOptions: { expiresIn: configService.get<DurationSpec>('jwt.expiresIn', '15m') },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthSupportService,
    RbacCacheService,
    AuthSessionService,
    OtpLoginService,
    RegistrationService,
    PasswordService,
    MfaService,
    LocalStrategy,
    JwtStrategy,
    LoggerService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
    { provide: APP_GUARD, useClass: SystemIpAllowlistGuard },
    { provide: APP_GUARD, useClass: StepUpGuard },
  ],
  exports: [AuthSessionService],
})
export class AuthModule {}
