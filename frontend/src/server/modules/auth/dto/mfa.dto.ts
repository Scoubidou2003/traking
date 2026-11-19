import { IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';
import { MfaMethod } from '@prisma/client';

const SIX_DIGITS = /^\d{6}$/;

/** Body for POST /auth/login/mfa/resend and /auth/login/mfa — carries the challenge. */
export class MfaChallengeDto {
  @ApiProperty({ description: 'The mfaToken returned by POST /auth/login' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  mfaToken: string;
}

export class MfaLoginDto extends MfaChallengeDto {
  @ApiProperty({
    example: '123456',
    description: '6-digit code (emailed, or from the authenticator app)',
  })
  @IsString()
  @Matches(SIX_DIGITS, { message: 'code must be a 6-digit number' })
  code: string;
}

/** Body for POST /auth/mfa/verify-enroll (authenticator-app confirmation). */
export class VerifyMfaCodeDto {
  @ApiProperty({ example: '123456', description: '6-digit TOTP code' })
  @IsString()
  @Matches(SIX_DIGITS, { message: 'code must be a 6-digit number' })
  code: string;
}

/** Body for POST /auth/step-up — re-authentication for sensitive operations. */
export class StepUpDto {
  @ApiProperty({ description: 'Current account password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;

  @ApiProperty({
    required: false,
    example: '123456',
    description:
      '2FA code when 2FA applies to the account — from the authenticator app, or ' +
      'the one mailed by POST /auth/step-up/send-code',
  })
  @IsOptional()
  @IsString()
  @Length(6, 6)
  code?: string;
}

// --- Responses -------------------------------------------------------------

export class MfaChallengeResponseDto {
  @ApiProperty({ example: true })
  mfaRequired: true;

  @ApiProperty({
    enum: MfaMethod,
    description: 'EMAIL: a code was just mailed. TOTP: read it from the authenticator app.',
  })
  mfaMethod: MfaMethod;

  @ApiProperty({ description: 'Short-lived token to pass back to /auth/login/mfa.' })
  mfaToken: string;
}

export class MfaEnrollResponseDto {
  @ApiProperty({ description: 'Base32 secret — display once for manual entry.' })
  secret: string;

  @ApiProperty({ description: 'otpauth:// URI to render as a QR code.' })
  otpauthUrl: string;
}

export class MfaStatusResponseDto {
  @ApiProperty({ description: 'Whether the user opted in to 2FA.' })
  enabled: boolean;

  @ApiProperty({ enum: MfaMethod, description: 'Method used when a code is asked for.' })
  method: MfaMethod;

  @ApiProperty({ description: 'Policy forces 2FA on this account; it cannot be disabled.' })
  required: boolean;
}
