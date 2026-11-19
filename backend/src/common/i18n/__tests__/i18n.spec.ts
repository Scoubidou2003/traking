import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { I18nModule, I18nService } from 'nestjs-i18n';
import * as path from 'path';

/**
 * Proves the translation files are wired and actually render localized output
 * (review finding F1). Loads the real src/i18n bundle and checks French
 * strings + the {length} interpolation fixed in F9.
 */
describe('i18n translations', () => {
  let app: INestApplication;
  let i18n: I18nService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        I18nModule.forRoot({
          fallbackLanguage: 'en',
          loaderOptions: { path: path.join(process.cwd(), 'src', 'i18n'), watch: false },
        }),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    i18n = app.get(I18nService);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('renders auth error messages in French', () => {
    expect(i18n.t('auth.login.accountDisabled', { lang: 'fr' })).toBe('Le compte est désactivé');
    expect(i18n.t('auth.password.currentIncorrect', { lang: 'fr' })).toBe(
      'Le mot de passe actuel est incorrect',
    );
    expect(i18n.t('auth.refreshToken.revoked', { lang: 'fr' })).toBe(
      'Le jeton de rafraîchissement a été révoqué',
    );
  });

  it('renders the same key in English for the default locale', () => {
    expect(i18n.t('auth.login.accountDisabled', { lang: 'en' })).toBe('Account is disabled');
  });

  it('interpolates the verification-code length (F9 drift fix)', () => {
    const fr = i18n.t('auth.validation.verificationCodeInvalid', {
      lang: 'fr',
      args: { length: 6 },
    });
    const en = i18n.t('auth.validation.verificationCodeInvalid', {
      lang: 'en',
      args: { length: 6 },
    });
    expect(fr).toContain('6');
    expect(en).toContain('6');
    expect(en).not.toContain('5');
  });

  it('localizes email subjects', () => {
    expect(i18n.t('email.passwordReset.subject', { lang: 'en' })).toBe('Password Reset Request');
    expect(i18n.t('email.loginOtp.subject', { lang: 'fr' })).toBe('Votre code de connexion');
  });
});
