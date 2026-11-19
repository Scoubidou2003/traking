/** Response shapes of the NestJS auth module (see backend AuthController). */

export interface LoginSessionResponse {
  accessToken: string;
  user: Record<string, unknown>;
}

export interface MfaChallengeResponse {
  mfaRequired: true;
  mfaMethod: 'EMAIL' | 'TOTP';
  mfaToken: string;
}

export type LoginApiResponse = LoginSessionResponse | MfaChallengeResponse;

export interface MessageResponse {
  message: string;
}

export interface RefreshResponse {
  accessToken: string;
}
