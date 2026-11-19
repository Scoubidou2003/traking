import { NextResponse } from 'next/server';
import { config } from '@/server/config';
import { buildOpenApiDocument } from '@/server/openapi/document';

/** GET /docs-json — the OpenAPI document (backend: SwaggerModule, SWAGGER_ENABLED). */
export function GET() {
  if (!config.get<boolean>('swagger.enabled')) {
    return NextResponse.json({ statusCode: 404, message: 'Not Found' }, { status: 404 });
  }
  return NextResponse.json(buildOpenApiDocument());
}
