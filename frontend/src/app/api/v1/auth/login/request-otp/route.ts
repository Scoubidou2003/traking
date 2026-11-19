import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { OtpChannel } from '@prisma/client';
import { OtpLoginService } from '@/server/modules/auth/services/otp-login.service';
import { RequestLoginOtpDto } from '@/server/modules/auth/dto/login-otp.dto';
import { requestContext } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/login/request-otp — backend: AuthController.requestLoginOtp. */
export const POST = route<RequestLoginOtpDto>({
  id: 'AuthController.requestLoginOtp',
  method: 'POST',
  path: '/api/v1/auth/login/request-otp',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: RequestLoginOtpDto,
  doc: { tag: 'Authentication', summary: 'Send a one-time sign-in code' },
  handler: async ({ body, request }) => {
    await inject(OtpLoginService).requestLoginOtp(
      body.email,
      body.channel ?? OtpChannel.EMAIL,
      requestContext(request)
    );
    return {
      message: t(
        'auth.messages.otpRequested',
        'If the email is eligible for OTP sign-in, a code has been sent.'
      ),
    };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
