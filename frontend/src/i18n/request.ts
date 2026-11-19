import { getRequestConfig } from 'next-intl/server';
import enCommon from '@/locales/en/common.json';
import enAuth from '@/locales/en/auth.json';
import enErrors from '@/locales/en/errors.json';
import frCommon from '@/locales/fr/common.json';
import frAuth from '@/locales/fr/auth.json';
import frErrors from '@/locales/fr/errors.json';
import enApp from '@/locales/en/app.json';
import frApp from '@/locales/fr/app.json';
import type { Messages, SupportedLocale } from '@/locales/types/types';

const localeMessages: Record<SupportedLocale, Messages> = {
  en: { common: enCommon, auth: enAuth, errors: enErrors, app: enApp },
  fr: { common: frCommon, auth: frAuth, errors: frErrors, app: frApp },
};

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = await requestLocale;
  const lang: SupportedLocale = locale === 'en' ? 'en' : 'fr';

  return {
    locale: lang,
    messages: localeMessages[lang],
  };
});
