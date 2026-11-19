import { route } from '@/server/http/route';
import { countriesService } from '@/server/modules/countries/countries.service';

/** GET /api/v1/countries — backend: CountriesController.list (public). */
export const GET = route({
  id: 'CountriesController.list',
  public: true,
  handler: ({ query, lang, headers }) => {
    headers.set('Cache-Control', 'public, max-age=86400');
    const requested = typeof query.lang === 'string' ? query.lang : undefined;
    return countriesService.list(requested ?? lang);
  },
});
