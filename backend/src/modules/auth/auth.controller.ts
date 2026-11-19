import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthSessionService } from './services/auth-session.service';
import { OtpLoginService } from './services/otp-login.service';
import { RegistrationService } from './services/registration.service';
import { PasswordService } from './services/password.service';
import { MfaService } from './services/mfa.service';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { StepUp, STEP_UP_COOKIE } from './decorators/step-up.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/authz/types';
import { AllowedWhilePasswordChange } from './decorators/allowed-while-password-change.decorator';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import {
  ResendVerificationDto,
  VerifyEmailByCodeDto,
  VerifyEmailByLinkDto,
} from './dto/verify-email.dto';
import { RequestPasswordResetDto } from './dto/request-password-reset.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto, ChangeInitialCredentialsDto } from './dto/change-password.dto';
import { RequestLoginOtpDto, VerifyLoginOtpDto } from './dto/login-otp.dto';
import { OtpChannel } from '@prisma/client';
import {
  AuthenticatedUserDto,
  LoginResponseDto,
  MessageResponseDto,
  RefreshResponseDto,
} from './dto/auth-response.dto';
import {
  MfaChallengeDto,
  MfaChallengeResponseDto,
  MfaEnrollResponseDto,
  MfaLoginDto,
  MfaStatusResponseDto,
  StepUpDto,
  VerifyMfaCodeDto,
} from './dto/mfa.dto';
import { BadRequestException } from '../../common/exceptions/custom-exceptions';
import { isBaseAdminEmail } from '../../common/constants/default-admins';
import { t } from '../../common/i18n/translate.util';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';
import { ApiValidationError } from '../../common/decorators/api-responses.decorator';

const REFRESH_COOKIE = 'refreshToken';

@ApiTags('Authentication')
@ApiExtraModels(LoginResponseDto, MfaChallengeResponseDto)
@Controller('auth')
// Stricter rate limit on the whole auth surface — login, register, reset
// and verification are the brute-force / enumeration / spam surface.
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class AuthController {
  constructor(
    private readonly authSessionService: AuthSessionService,
    private readonly otpLoginService: OtpLoginService,
    private readonly registrationService: RegistrationService,
    private readonly passwordService: PasswordService,
    private readonly mfaService: MfaService,
  ) {}

  // ---------------------------------------------------------------------------
  // Public endpoints
  // ---------------------------------------------------------------------------

  @Public()
  @UseGuards(LocalAuthGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate with email and password',
    description:
      'Returns a session on success. For accounts that require 2FA (opted in, or ' +
      'a privileged role when MFA_REQUIRED_FOR_PRIVILEGED is on) responds with ' +
      '`{ mfaRequired: true, mfaMethod, mfaToken }` instead — for EMAIL a code has ' +
      'just been mailed. Complete the sign-in via /auth/login/mfa.',
  })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({
    description:
      'A session, OR a two-factor challenge. Any account that opted in is ' +
      'challenged, so BOTH shapes are normal — branch on `mfaRequired` before ' +
      'reading `accessToken`.',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(LoginResponseDto) },
        { $ref: getSchemaPath(MfaChallengeResponseDto) },
      ],
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid credentials, or the account is disabled.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  @ApiTooManyRequestsResponse({ description: 'Too many attempts.', type: ErrorResponseDto })
  async login(
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto | MfaChallengeResponseDto> {
    const outcome = await this.authSessionService.beginLogin(user, this.context(req));
    if (outcome.kind === 'mfa') {
      return { mfaRequired: true, mfaMethod: outcome.method, mfaToken: outcome.challengeToken };
    }
    this.setRefreshCookie(res, outcome.pair.refreshToken, outcome.pair.refreshExpiresAt);
    return { accessToken: outcome.pair.accessToken, user: this.projectUser(outcome.user) };
  }

  @Public()
  @Post('login/mfa/resend')
  @HttpCode(HttpStatus.OK)
  // Every call mails a code — keep it well under the auth-wide limit.
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Mail a new sign-in code for a pending EMAIL challenge',
    description: 'Invalidates the previous code. A no-op for authenticator-app (TOTP) accounts.',
  })
  @ApiBody({ type: MfaChallengeDto })
  @ApiOkResponse({ description: 'A new code was mailed.', type: MessageResponseDto })
  @ApiUnauthorizedResponse({
    description: 'The mfaToken is invalid or has expired (they are short-lived).',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  @ApiTooManyRequestsResponse({ description: 'Too many requests.', type: ErrorResponseDto })
  async loginMfaResend(@Body() dto: MfaChallengeDto): Promise<MessageResponseDto> {
    await this.authSessionService.resendMfaLoginCode(dto.mfaToken);
    return { message: t('auth.mfa.codeSent', 'A new code has been sent to your email.') };
  }

  @Public()
  @Post('login/mfa')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete login by verifying the 2FA code (emailed or TOTP)' })
  @ApiBody({ type: MfaLoginDto })
  @ApiOkResponse({ description: 'The established session.', type: LoginResponseDto })
  @ApiUnauthorizedResponse({
    description: 'The code is wrong, or the mfaToken is invalid or expired.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async loginMfa(
    @Body() dto: MfaLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const { pair, user } = await this.authSessionService.completeMfaLogin(
      dto.mfaToken,
      dto.code,
      this.context(req),
    );
    this.setRefreshCookie(res, pair.refreshToken, pair.refreshExpiresAt);
    return { accessToken: pair.accessToken, user: this.projectUser(user) };
  }

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new end-user account' })
  @ApiBody({ type: RegisterDto })
  @ApiCreatedResponse({
    description: 'Registered. A verification email has been sent.',
    type: MessageResponseDto,
  })
  @ApiValidationError()
  @ApiConflictResponse({
    description: 'An account with this email already exists.',
    type: ErrorResponseDto,
  })
  async register(@Body() dto: RegisterDto, @Req() req: Request): Promise<MessageResponseDto> {
    await this.registrationService.register(dto, this.context(req));
    return {
      message: t(
        'auth.messages.registered',
        'User created. Check your inbox to verify your email.',
      ),
    };
  }

  @Public()
  // Called on every page load by web clients that keep the access token in
  // memory; many users can share one IP (depot / office NAT). Refresh tokens are
  // random and rotated with reuse detection, so the strict 10/min class limit
  // (meant for credential guessing) is relaxed here.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh token and return a new access token' })
  @ApiOkResponse({ description: 'A fresh access token.', type: RefreshResponseDto })
  @ApiUnauthorizedResponse({
    description:
      'The refresh cookie is missing, expired, or has already been rotated ' +
      '(reuse revokes the whole token family).',
    type: ErrorResponseDto,
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshResponseDto> {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
    const raw = cookies?.[REFRESH_COOKIE];
    if (!raw) throw new BadRequestException('Refresh cookie missing');
    const { accessToken, refreshToken, refreshExpiresAt } =
      await this.authSessionService.refreshTokens(raw, this.context(req));
    this.setRefreshCookie(res, refreshToken, refreshExpiresAt);
    return { accessToken };
  }

  @Public()
  @Post('verify-email/code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify email by entering the 6-digit code' })
  @ApiBody({ type: VerifyEmailByCodeDto })
  @ApiOkResponse({ description: 'Email verified.', type: MessageResponseDto })
  @ApiBadRequestResponse({
    description: 'The code is wrong or has expired.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async verifyByCode(@Body() dto: VerifyEmailByCodeDto): Promise<MessageResponseDto> {
    await this.registrationService.verifyEmailByCode(dto.email, dto.code);
    return { message: t('auth.messages.emailVerified', 'Email verified. You can now log in.') };
  }

  @Public()
  @Post('verify-email/link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify email by submitting the link token' })
  @ApiBody({ type: VerifyEmailByLinkDto })
  @ApiOkResponse({ description: 'Email verified.', type: MessageResponseDto })
  @ApiBadRequestResponse({
    description: 'The token is invalid or has expired.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async verifyByLinkPost(@Body() dto: VerifyEmailByLinkDto): Promise<MessageResponseDto> {
    await this.registrationService.verifyEmailByLink(dto.token);
    return { message: t('auth.messages.emailVerified', 'Email verified. You can now log in.') };
  }

  @Public()
  @Get('verify-email')
  @ApiOperation({ summary: 'Verify email via the link in the email (GET shortcut)' })
  @ApiQuery({
    name: 'token',
    required: true,
    type: String,
    description: 'Verification token from the email link',
  })
  @ApiOkResponse({ description: 'Email verified.', type: MessageResponseDto })
  @ApiBadRequestResponse({
    description: 'The token is missing, invalid or expired.',
    type: ErrorResponseDto,
  })
  async verifyByLinkGet(@Query('token') token: string): Promise<MessageResponseDto> {
    if (!token) throw new BadRequestException('token query parameter is required');
    await this.registrationService.verifyEmailByLink(token);
    return { message: t('auth.messages.emailVerified', 'Email verified. You can now log in.') };
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resend a verification email (silent — always 200)' })
  @ApiBody({ type: ResendVerificationDto })
  @ApiOkResponse({
    description:
      'Always 200 with the same message whether or not the address exists — ' +
      'do not branch on it to probe for accounts.',
    type: MessageResponseDto,
  })
  @ApiValidationError()
  async resendVerification(@Body() dto: ResendVerificationDto): Promise<MessageResponseDto> {
    await this.registrationService.resendVerification(dto.email);
    return {
      message: t(
        'auth.messages.verificationResent',
        'If the email exists and is not yet verified, a new code has been sent.',
      ),
    };
  }

  @Public()
  @Post('request-password-reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password-reset link (silent — always 200)' })
  @ApiBody({ type: RequestPasswordResetDto })
  @ApiOkResponse({
    description:
      'Always 200 with the same message whether or not the address exists ' +
      '(anti-enumeration). Never branch on it.',
    type: MessageResponseDto,
  })
  @ApiValidationError()
  async requestPasswordReset(@Body() dto: RequestPasswordResetDto): Promise<MessageResponseDto> {
    await this.passwordService.requestPasswordReset(dto.email);
    return {
      message: t(
        'auth.messages.passwordResetRequested',
        'If the email exists, a reset link has been sent.',
      ),
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a password reset using the emailed token' })
  @ApiBody({ type: ResetPasswordDto })
  @ApiOkResponse({ description: 'Password reset.', type: MessageResponseDto })
  @ApiBadRequestResponse({
    description: 'The token is invalid, already used, or expired.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<MessageResponseDto> {
    await this.passwordService.resetPassword(dto.token, dto.newPassword);
    return {
      message: t(
        'auth.messages.passwordReset',
        'Password updated. Please log in with the new password.',
      ),
    };
  }

  @Public()
  @Post('login/request-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request a one-time sign-in code (silent — always 200)',
    description:
      'Triggers an OTP via the requested channel for accounts whose ' +
      'loginMethod is OTP or BOTH. Always returns 200 to avoid email enumeration.',
  })
  @ApiBody({ type: RequestLoginOtpDto })
  @ApiOkResponse({
    description: 'Always 200, whether or not the address exists (anti-enumeration).',
    type: MessageResponseDto,
  })
  @ApiValidationError()
  @ApiTooManyRequestsResponse({ description: 'Too many requests.', type: ErrorResponseDto })
  async requestLoginOtp(
    @Body() dto: RequestLoginOtpDto,
    @Req() req: Request,
  ): Promise<MessageResponseDto> {
    await this.otpLoginService.requestLoginOtp(
      dto.email,
      dto.channel ?? OtpChannel.EMAIL,
      this.context(req),
    );
    return {
      message: t(
        'auth.messages.otpRequested',
        'If the email is eligible for OTP sign-in, a code has been sent.',
      ),
    };
  }

  @Public()
  @Post('login/verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Exchange an OTP for access + refresh tokens',
    description: 'When the account has 2FA, returns an MFA challenge instead (as /auth/login).',
  })
  @ApiBody({ type: VerifyLoginOtpDto })
  @ApiOkResponse({
    description: 'The established session, or an MFA challenge.',
    type: LoginResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'The code is wrong or has expired.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async verifyLoginOtp(
    @Body() dto: VerifyLoginOtpDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto | MfaChallengeResponseDto> {
    const user = await this.otpLoginService.verifyLoginOtp(dto.email, dto.code, this.context(req));
    // Same second-factor gate as the password sign-in: a code received by
    // email/SMS never bypasses the account's 2FA.
    const outcome = await this.authSessionService.beginLogin(user, this.context(req));
    if (outcome.kind === 'mfa') {
      return { mfaRequired: true, mfaMethod: outcome.method, mfaToken: outcome.challengeToken };
    }
    this.setRefreshCookie(res, outcome.pair.refreshToken, outcome.pair.refreshExpiresAt);
    return { accessToken: outcome.pair.accessToken, user: this.projectUser(outcome.user) };
  }

  // ---------------------------------------------------------------------------
  // Authenticated endpoints
  // ---------------------------------------------------------------------------

  @Authenticated()
  @AllowedWhilePasswordChange()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke the refresh token and clear the cookie' })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({
    description: 'Session ended and the refresh cookie cleared.',
    type: MessageResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  async logout(
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MessageResponseDto> {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
    await this.authSessionService.logout(cookies?.[REFRESH_COOKIE], user);
    res.clearCookie(REFRESH_COOKIE, this.refreshCookieOptions());
    return { message: t('auth.messages.loggedOut', 'Logged out.') };
  }

  @Authenticated()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('me')
  @ApiOperation({ summary: 'Return the current authenticated user' })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({
    description: 'The authenticated principal, with roles and flattened permissions.',
    type: AuthenticatedUserDto,
  })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  async me(@CurrentUser() user: RequestUser): Promise<AuthenticatedUserDto> {
    return this.projectUser(user);
  }

  @Authenticated()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change your password (current password required)' })
  @ApiBearerAuth('JWT')
  @ApiBody({ type: ChangePasswordDto })
  @ApiOkResponse({
    description: 'Password changed. Existing sessions are revoked — log in again.',
    type: MessageResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Not authenticated, or the current password is wrong.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
  ): Promise<MessageResponseDto> {
    await this.passwordService.changePassword(userId, dto.currentPassword, dto.newPassword);
    return {
      message: t('auth.messages.passwordChanged', 'Password updated. Please log in again.'),
    };
  }

  @Authenticated()
  @AllowedWhilePasswordChange()
  @Post('change-initial-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Complete the admin first-sign-in password change',
    description:
      'Only callable while the account has mustChangePassword=true. May also ' +
      'personalise the still-default seed email via the optional newEmail field.',
  })
  @ApiBearerAuth('JWT')
  @ApiBody({ type: ChangeInitialCredentialsDto })
  @ApiOkResponse({
    description: 'Lockout cleared. The rest of the API becomes reachable once you log in again.',
    type: MessageResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Not authenticated, or the current password is wrong.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async changeInitialPassword(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangeInitialCredentialsDto,
  ): Promise<MessageResponseDto> {
    const { emailChanged } = await this.passwordService.changeInitialPassword(
      userId,
      dto.currentPassword,
      dto.newPassword,
      dto.newEmail,
    );
    return {
      message: emailChanged
        ? t(
            'auth.messages.initialCredentialsChanged',
            'Initial password and email changed. Please log in again with your new email.',
          )
        : t(
            'auth.messages.initialPasswordChanged',
            'Initial password changed. Please log in again.',
          ),
    };
  }

  // ---------------------------------------------------------------------------
  // MFA management (authenticated)
  // ---------------------------------------------------------------------------

  @Authenticated()
  @Get('mfa')
  @ApiOperation({ summary: 'Current 2FA settings of the signed-in user' })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({ type: MfaStatusResponseDto })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  async mfaStatus(@CurrentUser() user: RequestUser): Promise<MfaStatusResponseDto> {
    return this.mfaService.getStatus(user.id, user.rank);
  }

  @Authenticated()
  // Changing the second factor needs a fresh re-authentication (step-up).
  @StepUp()
  @Post('mfa/email/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Turn on 2FA with emailed codes (the default method)',
    description: 'Switch to an authenticator app later via /auth/mfa/enroll.',
  })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({ description: 'Two-factor enabled.', type: MessageResponseDto })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  @ApiConflictResponse({
    description: 'Two-factor is already enabled on this account.',
    type: ErrorResponseDto,
  })
  async mfaEnableEmail(@CurrentUser('id') userId: string): Promise<MessageResponseDto> {
    await this.mfaService.enableEmail(userId);
    return { message: t('auth.mfa.enabled', 'Two-factor authentication enabled.') };
  }

  @Authenticated()
  // Changing the second factor needs a fresh re-authentication (step-up).
  @StepUp()
  @Post('mfa/enroll')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Begin authenticator-app (TOTP) enrolment for the current user',
    description:
      'Returns a secret + otpauth URI. Allowed with 2FA off or on email; the ' +
      'current method keeps working until /auth/mfa/verify-enroll confirms.',
  })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({
    description: 'Provisioning material. Render `otpauthUrl` as a QR code.',
    type: MfaEnrollResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  @ApiConflictResponse({
    description: 'An authenticator app is already set up on this account.',
    type: ErrorResponseDto,
  })
  async mfaEnroll(@CurrentUser('id') userId: string): Promise<MfaEnrollResponseDto> {
    return this.mfaService.beginEnrollment(userId);
  }

  @Authenticated()
  // Changing the second factor needs a fresh re-authentication (step-up).
  @StepUp()
  @Post('mfa/verify-enroll')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm authenticator-app enrolment with its first code',
    description: 'Enables 2FA if it was off and makes TOTP the active method.',
  })
  @ApiBearerAuth('JWT')
  @ApiBody({ type: VerifyMfaCodeDto })
  @ApiOkResponse({ description: 'Authenticator app enabled.', type: MessageResponseDto })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  @ApiBadRequestResponse({
    description: 'The code is wrong, or no enrolment is pending.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async mfaVerifyEnroll(
    @CurrentUser('id') userId: string,
    @Body() dto: VerifyMfaCodeDto,
  ): Promise<MessageResponseDto> {
    await this.mfaService.confirmEnrollment(userId, dto.code);
    return { message: t('auth.mfa.totpEnabled', 'Authenticator app enabled.') };
  }

  @Authenticated()
  @StepUp()
  @Post('mfa/switch-to-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Replace the authenticator app with emailed codes (requires step-up)',
  })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({ description: 'Now using emailed codes.', type: MessageResponseDto })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  @ApiBadRequestResponse({
    description: 'No authenticator app is set up on this account.',
    type: ErrorResponseDto,
  })
  async mfaSwitchToEmail(@CurrentUser('id') userId: string): Promise<MessageResponseDto> {
    await this.mfaService.switchToEmail(userId);
    return { message: t('auth.mfa.switchedToEmail', 'You will now receive codes by email.') };
  }

  @Authenticated()
  @StepUp()
  @Post('mfa/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disable 2FA (requires step-up re-authentication)' })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({ description: 'Two-factor disabled.', type: MessageResponseDto })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  @ApiBadRequestResponse({
    description: 'Two-factor is mandatory for this account and cannot be disabled.',
    type: ErrorResponseDto,
  })
  async mfaDisable(@CurrentUser() user: RequestUser): Promise<MessageResponseDto> {
    await this.mfaService.disable(user.id, user.rank);
    return { message: t('auth.mfa.disabled', 'Two-factor authentication disabled.') };
  }

  // ---------------------------------------------------------------------------
  // Step-up re-authentication
  // ---------------------------------------------------------------------------

  @Authenticated()
  @Post('step-up')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Re-authenticate to unlock sensitive operations for a short window',
    description:
      'Verifies the current password (and a 2FA code when 2FA applies — from the ' +
      'authenticator app, or mailed by /auth/step-up/send-code) and sets a ' +
      'short-lived step-up cookie required by @StepUp-protected routes.',
  })
  @ApiBearerAuth('JWT')
  @ApiBody({ type: StepUpDto })
  @ApiOkResponse({
    description:
      'Re-authenticated. A short-lived step-up cookie is set; @StepUp-protected ' +
      'routes accept it until it expires.',
    type: MessageResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Not authenticated, or the password/2FA code is wrong.',
    type: ErrorResponseDto,
  })
  @ApiValidationError()
  async stepUp(
    @CurrentUser() user: RequestUser,
    @Body() dto: StepUpDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MessageResponseDto> {
    const { token, expiresAt } = await this.authSessionService.issueStepUpToken(
      user,
      dto.password,
      dto.code,
    );
    res.cookie(STEP_UP_COOKIE, token, { ...this.refreshCookieOptions(), expires: expiresAt });
    return { message: t('auth.stepUp.granted', 'Re-authentication successful.') };
  }

  @Authenticated()
  @Post('step-up/send-code')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Mail a step-up 2FA code (EMAIL method)',
    description: 'A no-op for authenticator-app accounts. Invalidates the previous code.',
  })
  @ApiBearerAuth('JWT')
  @ApiOkResponse({ description: 'A code was mailed.', type: MessageResponseDto })
  @ApiUnauthorizedResponse({ description: 'Not authenticated.', type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ description: 'Too many requests.', type: ErrorResponseDto })
  async stepUpSendCode(@CurrentUser('id') userId: string): Promise<MessageResponseDto> {
    await this.authSessionService.sendStepUpCode(userId);
    return { message: t('auth.mfa.codeSent', 'A new code has been sent to your email.') };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private projectUser(user: RequestUser): AuthenticatedUserDto {
    return {
      id: user.id,
      email: user.email,
      type: user.type,
      isEmailVerified: user.isEmailVerified,
      mustChangePassword: user.mustChangePassword,
      canPersonalizeEmail: user.mustChangePassword && isBaseAdminEmail(user.email),
      roles: user.roles,
      permissions: user.permissions,
    };
  }

  private context(req: Request): { ipAddress?: string; userAgent?: string } {
    return {
      ipAddress: req.ip,
      userAgent: req.get('user-agent') ?? undefined,
    };
  }

  private setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(REFRESH_COOKIE, token, {
      ...this.refreshCookieOptions(),
      expires: expiresAt,
    });
  }

  private refreshCookieOptions(): {
    httpOnly: true;
    secure: boolean;
    sameSite: 'strict';
    path: string;
  } {
    return {
      httpOnly: true,
      // Any deployed environment (staging included) runs behind HTTPS.
      secure: ['production', 'staging'].includes(
        process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development',
      ),
      sameSite: 'strict',
      path: '/',
    };
  }
}
