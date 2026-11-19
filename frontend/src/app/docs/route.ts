import { NextResponse } from 'next/server';
import { config } from '@/server/config';

/**
 * GET /docs — Swagger UI for /docs-json (backend: SwaggerModule.setup('docs'),
 * same UI options). Swagger UI is loaded from cdnjs, pinned.
 */
const SWAGGER_UI = 'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14';

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>HexaTrace API Docs</title>
  <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.min.css" />
  <style>.swagger-ui .topbar { background-color: #1a1a1a; } body { margin: 0; background: #fff; }</style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${SWAGGER_UI}/swagger-ui-bundle.min.js" crossorigin="anonymous"></script>
  <script src="/docs/init.js"></script>
</body>
</html>`;

export function GET() {
  if (!config.get<boolean>('swagger.enabled')) {
    return NextResponse.json({ statusCode: 404, message: 'Not Found' }, { status: 404 });
  }
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': [
        "default-src 'self'",
        `script-src 'self' https://cdnjs.cloudflare.com`,
        `style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com`,
        "img-src 'self' data: https:",
        "connect-src 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    },
  });
}
