import { methodNotFound } from '@/server/http/not-found';

/** Any /api path without a route handler: Nest's 404 "Cannot <METHOD> <path>". */
export const GET = methodNotFound;
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
