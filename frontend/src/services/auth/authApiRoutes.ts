export const authApiRoutes = {
  login: '/auth/login',
  loginMfa: '/auth/login/mfa',
  register: '/auth/register',
  logout: '/auth/logout',
  refresh: '/auth/refresh',
  me: '/auth/me',
  forgotPassword: '/auth/request-password-reset',
  resetPassword: '/auth/reset-password',
  changeInitialPassword: '/auth/change-initial-password',
  changePassword: '/auth/change-password',
  verifyEmail: '/auth/verify-email/code',
  sendVerificationCode: '/auth/resend-verification',
} as const;
