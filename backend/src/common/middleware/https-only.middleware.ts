import type { NextFunction, Request, Response } from 'express';

/**
 * Forces HTTPS. Behind a TLS-terminating proxy, `req.secure` comes from
 * X-Forwarded-Proto, so `trust proxy` (TRUST_PROXY_HOPS) must be set.
 *
 * - GET/HEAD over plain HTTP → 308 to the same URL in https.
 * - Any other method → 403: redirecting would make the client resend its body
 *   (credentials, personal data) in clear a second time.
 * - Paths under `exemptPrefix` (health probes from the container network) pass.
 */
export function httpsOnly(exemptPrefix?: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.secure || (exemptPrefix && req.path.startsWith(exemptPrefix))) return next();
    if (req.method === 'GET' || req.method === 'HEAD') {
      const host = req.headers.host;
      if (host) {
        res.redirect(308, `https://${host}${req.originalUrl}`);
        return;
      }
    }
    res.status(403).json({
      statusCode: 403,
      message: 'HTTPS is required',
      errorCode: 'HTTPS_REQUIRED',
    });
  };
}
