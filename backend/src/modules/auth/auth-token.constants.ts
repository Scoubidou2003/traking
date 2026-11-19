/**
 * Non-access JWTs (MFA login challenge, step-up re-auth) carry a `purpose`
 * claim. Access tokens NEVER carry one, so JwtStrategy rejects any bearer token
 * that has a purpose — this prevents a short-lived challenge/step-up token from
 * being replayed as a full session token even though they share a signing key.
 */
export const TokenPurpose = {
  MFA_CHALLENGE: 'mfa_challenge',
  STEP_UP: 'step_up',
} as const;

export type TokenPurpose = (typeof TokenPurpose)[keyof typeof TokenPurpose];

export interface PurposeTokenPayload {
  sub: string;
  purpose: TokenPurpose;
  iat?: number;
  exp?: number;
}
