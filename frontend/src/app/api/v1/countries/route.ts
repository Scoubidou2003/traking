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
