import type { DtoClass } from '../http/validation';
import type { RouteAccess } from '../auth/guards';
import type { MultipartSpec } from '../http/multipart';
import type { ThrottleOverride } from '../http/throttle';

/** Documentation of a route handler (backend: @ApiTags / @ApiOperation). */
export interface RouteDoc {
  tag: string;
  summary?: string;
  description?: string;
}

/** What /docs needs to know about a route handler (filled by `route()`). */
export interface RegisteredRoute {
  id: string;
  method: string;
  path: string;
  public?: boolean;
  access?: RouteAccess;
  throttle?: ThrottleOverride | false;
  body?: DtoClass<object>;
  query?: DtoClass<object>;
  multipart?: MultipartSpec;
  status?: number;
  doc?: RouteDoc;
}

const globalRegistry = globalThis as unknown as { __hexatraceRoutes?: Map<string, RegisteredRoute> };
const routes: Map<string, RegisteredRoute> = (globalRegistry.__hexatraceRoutes ??= new Map());

export function registerRoute(route: RegisteredRoute): void {
  routes.set(`${route.method} ${route.path}`, route);
}

export function registeredRoutes(): RegisteredRoute[] {
  return [...routes.values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}
