import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import * as crypto from 'crypto';
import { requestContextStorage } from '../context/request-context.als';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId?: string;
      requestStartTime?: number;
    }
  }
}

/**
 * Middleware to add request context (ID, start time) to each request
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    // Generate unique request ID
    req.requestId = crypto.randomUUID();
    req.requestStartTime = Date.now();

    // Add request ID to response headers
    res.setHeader('X-Request-Id', req.requestId);

    // Run the rest of the request inside an ALS scope so downstream service
    // logs can pick up the correlation id without it being passed explicitly.
    requestContextStorage.run({ requestId: req.requestId }, () => next());
  }
}
