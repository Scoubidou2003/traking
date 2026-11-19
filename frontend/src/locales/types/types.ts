import enCommon from '@/locales/en/common.json';
import enAuth from '@/locales/en/auth.json';
import enErrors from '@/locales/en/errors.json';
import enApp from '@/locales/en/app.json';

export type Messages = {
  common: typeof enCommon;
  auth: typeof enAuth;
  errors: typeof enErrors;
  app: typeof enApp;
};

export type SupportedLocale = 'en' | 'fr';
