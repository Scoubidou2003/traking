/**
 * Access-token holder.
 *
 * The access token lives in memory only — never in localStorage/sessionStorage,
 * where any injected script could read it. It is short-lived (15 min) and is
 * re-obtained on page load from the refresh token, which the API keeps in an
 * HttpOnly, SameSite=Strict cookie that JavaScript cannot read at all.
 */

interface JwtPayload {
  exp?: number;
  sub?: string;
  [key: string]: unknown;
}

let accessToken: string | null = null;

function decodeJwt(token: string): JwtPayload | null {
  try {
    const payload = token.split('.')[1];
    const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decoded) as JwtPayload;
  } catch {
    return null;
  }
}

export const TokenManager = {
  setAccessToken(token: string): void {
    accessToken = token;
  },

  getAccessToken(): string | null {
    return accessToken;
  },

  clearTokens(): void {
    accessToken = null;
  },

  isTokenExpired(): boolean {
    if (!accessToken) return true;
    const payload = decodeJwt(accessToken);
    if (!payload?.exp) return true;
    return Date.now() >= payload.exp * 1000;
  },

  getTimeUntilExpiry(): number | null {
    if (!accessToken) return null;
    const payload = decodeJwt(accessToken);
    if (!payload?.exp) return null;
    return payload.exp * 1000 - Date.now();
  },

  isAuthenticated(): boolean {
    return accessToken !== null && !this.isTokenExpired();
  },
};
