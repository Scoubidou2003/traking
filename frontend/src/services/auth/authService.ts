import { HttpClient } from '@/core/http/httpClient';
import { TokenManager } from '@/core/http/tokenManager';
import { AuthMapper } from './mappers/authMapper';
import { authApiRoutes } from './authApiRoutes';
import type { DefaultResponse } from '@/core/types/apiResponse';
import type { AuthUser } from '@/types/auth/authUser';
import type { LoginDto } from './dtos/loginDto';
import type { RegisterDto } from './dtos/registerDto';
import type {
  LoginApiResponse,
  MessageResponse,
  MfaChallengeResponse,
} from './responses/authApiResponses';

export type LoginOutcome =
  { kind: 'session'; user: AuthUser } | { kind: 'mfa'; challenge: MfaChallengeResponse };

/**
 * Client of the backend AuthController. The refresh token never transits
 * through JavaScript: the API sets/rotates it as an HttpOnly cookie, and this
 * service only ever handles the short-lived access token (kept in memory).
 */
export class AuthService extends HttpClient {
  async login(dto: LoginDto): Promise<LoginOutcome> {
    const result = await this.post<LoginApiResponse>(authApiRoutes.login, dto);
    if ('mfaRequired' in result) return { kind: 'mfa', challenge: result };
    TokenManager.setAccessToken(result.accessToken);
    return { kind: 'session', user: AuthMapper.fromRaw(result.user) };
  }

  async completeMfa(mfaToken: string, code: string): Promise<AuthUser> {
    const result = await this.post<{ accessToken: string; user: Record<string, unknown> }>(
      authApiRoutes.loginMfa,
      { mfaToken, code }
    );
    TokenManager.setAccessToken(result.accessToken);
    return AuthMapper.fromRaw(result.user);
  }

  /** Exchange the refresh cookie for a new access token (page load, expiry). */
  async refresh(): Promise<void> {
    await this.refreshSession();
  }

  async register(dto: RegisterDto): Promise<DefaultResponse> {
    const result = await this.post<MessageResponse>(authApiRoutes.register, dto);
    return { isSuccess: true, message: result.message };
  }

  async logout(): Promise<DefaultResponse> {
    try {
      await this.post(authApiRoutes.logout);
    } catch {
      // Best-effort — always clear local state
    } finally {
      TokenManager.clearTokens();
    }
    return { isSuccess: true, message: 'Logged out successfully' };
  }

  async me(): Promise<AuthUser> {
    const result = await this.get<Record<string, unknown>>(authApiRoutes.me);
    return AuthMapper.fromRaw(result);
  }

  async forgotPassword(email: string): Promise<DefaultResponse> {
    const result = await this.post<MessageResponse>(authApiRoutes.forgotPassword, { email });
    return { isSuccess: true, message: result.message };
  }

  async resetPassword(token: string, password: string): Promise<DefaultResponse> {
    const result = await this.post<MessageResponse>(authApiRoutes.resetPassword, {
      token,
      newPassword: password,
    });
    return { isSuccess: true, message: result.message };
  }

  /** First sign-in with a temporary password. The API ends the session afterwards. */
  async changeInitialPassword(currentPassword: string, newPassword: string): Promise<string> {
    const result = await this.post<MessageResponse>(authApiRoutes.changeInitialPassword, {
      currentPassword,
      newPassword,
    });
    TokenManager.clearTokens();
    return result.message;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<string> {
    const result = await this.post<MessageResponse>(authApiRoutes.changePassword, {
      currentPassword,
      newPassword,
    });
    return result.message;
  }

  async sendVerificationCode(): Promise<{ message: string; expiresIn: number }> {
    return this.post(authApiRoutes.sendVerificationCode);
  }

  async verifyEmail(code: string): Promise<DefaultResponse> {
    const result = await this.post<MessageResponse>(authApiRoutes.verifyEmail, { code });
    return { isSuccess: true, message: result.message };
  }
}

export const authService = new AuthService();
