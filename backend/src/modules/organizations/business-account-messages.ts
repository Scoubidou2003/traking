/**
 * Copy of the "your business space is ready" email, in the organization's
 * language (the request comes from an anonymous visitor: there is no request
 * locale to follow once the platform team approves it).
 */
export interface BusinessAccountCopy {
  subject: string;
  headline: string;
  body: string;
  organizationLabel: string;
  emailLabel: string;
  passwordLabel: string;
  passwordHint: string | null;
  cta: string;
  footer: string;
}

type Variant = 'converted' | 'created';

const COPY = {
  fr: {
    subject: (org: string) => `Votre espace entreprise ${org} est prêt`,
    headline: 'Votre espace entreprise est prêt',
    body: {
      converted:
        'Bonne nouvelle : votre demande a été acceptée. Votre compte devient le compte propriétaire de votre entreprise. Connectez-vous avec votre mot de passe habituel.',
      created:
        'Bonne nouvelle : votre demande a été acceptée et votre espace entreprise a été créé. Connectez-vous avec le mot de passe temporaire ci-dessous.',
    },
    organizationLabel: 'Entreprise :',
    emailLabel: 'Identifiant :',
    passwordLabel: 'Mot de passe temporaire :',
    passwordHint:
      'Il vous sera demandé de choisir votre propre mot de passe à la première connexion.',
    cta: 'Accéder à mon espace',
    footer: 'Vous recevez cet e-mail suite à votre demande de compte entreprise.',
  },
  en: {
    subject: (org: string) => `Your business space ${org} is ready`,
    headline: 'Your business space is ready',
    body: {
      converted:
        'Good news: your request has been approved. Your account is now the owner account of your company. Sign in with your usual password.',
      created:
        'Good news: your request has been approved and your business space has been created. Sign in with the temporary password below.',
    },
    organizationLabel: 'Company:',
    emailLabel: 'Sign-in email:',
    passwordLabel: 'Temporary password:',
    passwordHint: 'You will be asked to choose your own password at first sign-in.',
    cta: 'Open my space',
    footer: 'You receive this email following your business account request.',
  },
} as const;

export function businessAccountCopy(
  locale: string,
  variant: Variant,
  organization: string,
): BusinessAccountCopy {
  const c = locale === 'en' ? COPY.en : COPY.fr;
  return {
    subject: c.subject(organization),
    headline: c.headline,
    body: c.body[variant],
    organizationLabel: c.organizationLabel,
    emailLabel: c.emailLabel,
    passwordLabel: c.passwordLabel,
    passwordHint: variant === 'created' ? c.passwordHint : null,
    cta: c.cta,
    footer: c.footer,
  };
}
