import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { countriesService } from '@/server/modules/countries/countries.service';

/** GET /api/v1/countries — backend: CountriesController.list (public). */
export const GET = route({
  id: 'CountriesController.list',
  method: 'GET',
  path: '/api/v1/countries',
  doc: {
    tag: 'Countries',
    summary:
      'All countries with calling code, trunk prefix, postal-code usage, currency and time zone',
  },
  public: true,
  handler: ({ query, lang, headers }) => {
    headers.set('Cache-Control', 'public, max-age=86400');
    const requested = typeof query.lang === 'string' ? query.lang : undefined;
    return countriesService.list(requested ?? lang);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
