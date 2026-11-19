/** Swagger UI bootstrap for /docs (served from this origin: the page's CSP has no inline script). */
const script = `window.ui = SwaggerUIBundle({
  url: '/docs-json',
  dom_id: '#swagger-ui',
  persistAuthorization: true,
  displayRequestDuration: true,
  filter: true,
  showExtensions: true,
  showCommonExtensions: true,
  docExpansion: 'list',
  defaultModelsExpandDepth: 3,
  defaultModelExpandDepth: 3,
});`;

export function GET() {
  return new Response(script, {
    headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}
