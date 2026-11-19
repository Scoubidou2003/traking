import { randomUUID } from 'crypto';
import type { NextRequest } from 'next/server';
import { HttpException, HttpStatus } from './exceptions';
import { toErrorResult } from './errors';

/**
 * Express's answer through Nest for a path or method with no route:
 * 404 "Cannot <METHOD> <path>", in the API error format.
 */
export function nestNotFound(req: NextRequest): Response {
  const url = new URL(req.url);
  const path = `${url.pathname}${url.search}`;
  const exception = new HttpException(
    { message: `Cannot ${req.method} ${url.pathname}`, error: 'Not Found', statusCode: 404 },
    HttpStatus.NOT_FOUND
  );
  exception.name = 'NotFoundException';
  const requestId = randomUUID();
  const { status, body } = toErrorResult(exception, {
    url: path,
    method: req.method,
    requestId,
    headers: req.headers,
    query: Object.fromEntries(url.searchParams),
    params: {},
  });
  return Response.json(body, { status, headers: { 'X-Request-Id': requestId } });
}

/** Export for the methods a path does not serve (Next would answer 405). */
export const methodNotFound = (req: NextRequest) => Promise.resolve(nestNotFound(req));

type Handler = (
  req: NextRequest,
  ctx: { params: Promise<Record<string, string | string[]>> }
) => Promise<Response>;

/**
 * For a static path that shadows a dynamic sibling (`users/me` vs
 * `users/[id]`): Express tried the next matching route, so a method the static
 * path does not serve reached the dynamic one with the segment as parameter
 * (DELETE /users/me → DELETE /users/:id with id = "me").
 */
export function delegateTo(handler: Handler, param: string, value: string) {
  // Next passes no params to a route without dynamic segments.
  return (req: NextRequest, ctx?: { params?: Promise<Record<string, string | string[]>> }) =>
    Promise.resolve(ctx?.params ?? {}).then(params =>
      handler(req, { params: Promise.resolve({ ...params, [param]: value }) })
    );
}
