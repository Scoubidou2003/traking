import documentation from './documentation.json';

/**
 * The OpenAPI document served at /docs-json (Swagger UI at /docs).
 *
 * The operations — summaries, descriptions, parameters, request bodies,
 * documented responses and schemas — are the API documentation written in the
 * NestJS backend (its @Api* annotations), kept in documentation.json. Every
 * route handler of the app is documented there and nothing else is: see
 * __tests__/documentation.spec.ts.
 */
type Operation = Record<string, unknown>;

interface Documentation {
  info: Record<string, unknown>;
  tags: unknown[];
  components: Record<string, unknown>;
  operations: Record<string, Operation>;
}

/** Routes deliberately left out of the documentation (as in the backend). */
export const UNDOCUMENTED_ROUTES = ['GET /api/v1/storage/local/{token}'];

export function buildOpenApiDocument(): Record<string, unknown> {
  const doc = documentation as unknown as Documentation;
  const paths: Record<string, Record<string, Operation>> = {};
  for (const [key, op] of Object.entries(doc.operations)) {
    const [method, path] = key.split(' ');
    (paths[path] ??= {})[method.toLowerCase()] = op;
  }
  const description = String(doc.info.description ?? '')
    .replace('# NestJS Enterprise Starter API', '# HexaTrace API')
    .replace(
      'A production-ready, enterprise-grade NestJS API with comprehensive features.',
      'The HexaTrace API, served by the Next.js application (route handlers under /api/v1).'
    );
  return {
    openapi: '3.0.0',
    info: { ...doc.info, title: 'HexaTrace API', description },
    servers: [{ url: '/', description: 'This deployment' }],
    tags: doc.tags,
    paths,
    components: doc.components,
  };
}
