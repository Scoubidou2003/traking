# Revue Frontend Next.js

- **Date :** 2026-07-14
- **Réviseur :** Claude (skill nextjs-frontend-review)
- **Périmètre :** dépôt complet sur la branche `main`
- **Méthode :** analyse en 13 points de contrôle — localiser les candidats par recherche, puis confirmer en lisant chaque fichier, sa frontière `'use client'` et ses appelants. Un résultat grep est une piste, pas un verdict.

## Vue d'ensemble

Ce starter template est bien architecturé et ses **couches côté client sont réellement solides** : un `HttpClient` abstrait typé avec un rafraîchissement de token à verrou unique (single-flight) correct, des **interfaces de contrat** de service, une frontière anti-corruption DTO/Response/**Mapper**, une taxonomie d'erreurs par sévérité, une fabrique de clés de requête (query-key factory), un QueryClient compatible SSR, et des clés i18n vérifiées à la compilation. Les enums sont utilisées pour les ensembles fixes (`ErrorSeverity`, `ErrorCategory`, `OAuthProvider`, `EventsKey`).

Les faiblesses se concentrent là où « Next.js prêt pour la production » se juge vraiment : **le modèle serveur de l'App Router, le SEO et le cache**. L'application est architecturée comme une SPA client qui se trouve tourner sur Next — auth, données et protection de routes sont tous côté client. Thèmes récurrents : (1) un vrai **bug d'exécution** (un Server Component qui invoque un hook client uniquement) ; (2) le **SEO est mince et les deux locales s'effondrent sur une seule URL non indexable** ; (3) la taxonomie d'erreurs élaborée n'a **aucune destination en production** et persiste des stacks dans le `localStorage` ; (4) des **chaînes de routes en dur** sont éparpillées dans 13 fichiers ; (5) **aucun test n'existe**.

## Synthèse des points de contrôle

| #   | Point de contrôle                          |          Statut           | Gravité max |
| --- | ------------------------------------------ | :-----------------------: | :---------: |
| 1   | Structure & découpage                      | ⚠️ Conforme avec réserves |     🟢      |
| 2   | Frontières Server/Client & modèle de rendu |      ❌ Non conforme      |     🔴      |
| 3   | Récupération des données & cache           | ⚠️ Conforme avec réserves |     🟡      |
| 4   | Gestion d'état (Zustand / React)           | ⚠️ Conforme avec réserves |     🟡      |
| 5   | Authentification & protection des routes   |      ❌ Non conforme      |     🟠      |
| 6   | Gestion des erreurs & error boundaries     |      ❌ Non conforme      |     🟠      |
| 7   | SEO & métadonnées                          |      ❌ Non conforme      |     🟠      |
| 8   | Internationalisation (i18n)                |      ❌ Non conforme      |     🟠      |
| 9   | Formulaires & validation                   | ⚠️ Conforme avec réserves |     🟡      |
| 10  | Performance & bundle                       |        ✅ Conforme        |     🟢      |
| 11  | Outillage, types & tests                   |      ❌ Non conforme      |     🟠      |
| 12  | Hygiène des fichiers (pages/composants)    | ⚠️ Conforme avec réserves |     🟡      |
| 13  | Enums & constantes (valeurs fixes)         |      ❌ Non conforme      |     🟠      |

**Bilan : 1 ✅ / 5 ⚠️ / 7 ❌**

---

## Constats

### 🔴 S1 — Critique

#### 1. Un Server Component appelle un hook client uniquement — la page de login plante au rendu `[CP2]`

- **Emplacement :** `src/app/[locale]/(auth)/login/page.tsx:6-7`

```tsx
export default function LoginPage() {
  const t = useText('auth');   // useText est 'use client' ; ce fichier n'a pas de 'use client'
```

- **Pourquoi c'est un problème :** `src/lib/shared/useText.ts` porte la directive `'use client'`. `login/page.tsx` n'a **aucune** directive `'use client'` et est donc rendu comme Server Component. Invoquer une fonction de frontière client depuis le serveur lève _« cannot call a client function from the server »_ — la route ne se rend pas. C'est la seule page qui fait cela (le grep confirme que toutes les pages auth voisines sont correctes), ce qui suggère qu'elle n'est pas exercée actuellement.
- **Recommandation :** soit ajouter `'use client'` en tête de fichier, soit utiliser l'API serveur de next-intl :

```tsx
import { getTranslations } from 'next-intl/server';
export default async function LoginPage() {
  const t = await getTranslations('auth');
```

### 🟠 S2 — Élevé

#### 2. Les deux locales s'effondrent sur une seule URL non indexable `[CP7]`

- **Emplacement :** `src/proxy.ts:3-8`

```ts
export default createMiddleware({
  locales: ['en', 'fr'],
  localePrefix: 'never',
  localeDetection: false,
});
```

- **Pourquoi c'est un problème :** avec `localePrefix: 'never'` + `localeDetection: false`, `en` et `fr` partagent une seule URL. Les moteurs de recherche n'indexent que ce que rend la locale par défaut, et les alternates `hreflang` sont impossibles — le site français est de fait invisible pour la recherche. Pour un template bilingue, cela ruine le SEO i18n.
- **Recommandation :** utiliser `localePrefix: 'as-needed'` (ou `'always'`) pour que chaque locale soit adressable indépendamment (`/fr/...`), puis émettre `alternates.languages` par route.

#### 3. Pas de `metadataBase`, métadonnées statiques non localisées, pas de metadata par route/sitemap/robots `[CP7]`

- **Emplacement :** `src/app/[locale]/layout.tsx:13-16`

```ts
export const metadata: Metadata = {
  title: 'myApp',
  description: 'A production-ready Next.js application',
};
```

- **Pourquoi c'est un problème :** un unique `title`/`description` en anglais en dur s'applique à toutes les routes et ne passe jamais par l'i18n. Pas de `metadataBase` (toute future URL OG/Twitter/canonique se résoudra sur la mauvaise origine), pas de `generateMetadata` par route, pas de `alternates.languages` (hreflang), pas de `openGraph`/`twitter`, pas de `app/sitemap.ts`, pas de `app/robots.ts`. Points positifs : `<html lang={locale}>` et `generateStaticParams` sont présents.
- **Recommandation :** définir `metadataBase` dans le layout racine ; ajouter `generateMetadata({ params })` par route en tirant titre/description localisés du catalogue ; ajouter `sitemap.ts` + `robots.ts`.

#### 4. Les messages d'erreur sont figés en français quelle que soit la locale, et deux helpers se contredisent `[CP8]`

- **Emplacement :** `src/lib/api/responseMessages.ts:7-8` vs `src/lib/errors/errorClassifier.ts:28-29`

```ts
// responseMessages.ts — français D'ABORD, toujours :
(data.messageFR as string) ?? (data.message as string) ?? …
// errorClassifier.ts — ordre inverse :
(responseData?.message as string) ?? (responseData?.messageFR as string) ?? …
```

- **Pourquoi c'est un problème :** un utilisateur anglophone voit un texte d'erreur en français, et les deux chemins qui affichent les erreurs d'API ordonnent les champs à l'inverse, si bien que la même erreur peut s'afficher différemment selon le chemin. Aucun ne consulte la locale active.
- **Recommandation :** résoudre le message depuis la locale courante (`useLocale()` / locale de la requête) via un seul helper partagé ; supprimer la préférence de langue en dur.

#### 5. Les routes protégées ne sont gardées que côté client — UX, pas sécurité `[CP5]`

- **Emplacement :** `src/components/auth/ProtectedRoute.tsx:11-20`

```tsx
useEffect(() => {
  if (!isAuthReady) return;
  if (!isAuthenticated) { router.push('/login'); return; }
  …
}, [isAuthReady, isAuthenticated, user, router]);
```

- **Pourquoi c'est un problème :** le garde s'exécute dans un `useEffect` client, donc le JS de la page protégée est livré et brièvement rendu avant que la redirection ne s'exécute. Comme l'auth est entièrement côté client (token en `sessionStorage`, `me()` au montage), les pages authentifiées ne peuvent jamais être rendues côté serveur avec l'utilisateur — chaque route protégée est « spinner puis hydratation ». C'est de la protection UX, pas du contrôle d'accès.
- **Recommandation :** garder dans `proxy.ts`/middleware ou dans un Server Component via `redirect()` (en lisant un cookie de refresh httpOnly) pour que les utilisateurs non authentifiés ne reçoivent jamais le contenu protégé.

#### 6. Le pipeline de log d'erreurs n'a aucune destination en production `[CP6]`

- **Emplacement :** `src/lib/errors/errorLogger.ts:75-85`

```ts
private static sendToMonitoring(logEntry: ErrorLogEntry): void {
  // TODO: integrate with Sentry or a similar service
  console.debug('[ErrorLogger] Would send to monitoring:', logEntry);
}
```

- **Pourquoi c'est un problème :** toute la taxonomie `AppError`/sévérité/catégorie — la partie la plus sophistiquée du code — se termine dans la `console` en production. Aucune erreur n'est réellement remontée quelque part.
- **Recommandation :** brancher une vraie destination (Sentry/etc.) dans `sendToMonitoring`, en mappant `ErrorSeverity` → niveau et `ErrorCategory` → tags.

#### 7. Les stacks d'erreur sont persistées dans le `localStorage` `[CP6]`

- **Emplacement :** `src/app/global-error.tsx:20-28` et `src/lib/errors/errorLogger.ts:63-73`

```ts
localStorage.setItem('global_error', JSON.stringify({ …, stack: error.stack }));
// et : localStorage.setItem('app_error_logs', JSON.stringify(errors.slice(0, 50)));
```

- **Pourquoi c'est un problème :** des traces de pile complètes (et tout contenu de message, potentiellement des données personnelles) sont écrites sur l'appareil et y persistent indéfiniment, lisibles par tout script de l'origine (amplificateur XSS). Ce n'est pas non plus une vraie stratégie de logging.
- **Recommandation :** ne pas persister les stacks côté client ; les envoyer plutôt à la destination de monitoring. Si l'on veut un fil d'Ariane local, ne stocker qu'un digest expurgé avec une durée de vie (TTL).

#### 8. Aucune configuration de tests `[CP11]`

- **Emplacement :** `package.json` (pas de script `test`, pas de runner, pas de Testing-Library)
- **Pourquoi c'est un problème :** un template « prêt pour la production » ne livre aucun test alors qu'il dispose de coutures parfaitement testables — le contrat `IAuthService`, `AuthMapper`, `classifyError` et les hooks. Le meilleur atout créé par l'architecture reste inutilisé.
- **Recommandation :** ajouter Vitest + React Testing-Library pour les unités (`classifyError`, `AuthMapper`, `TokenManager`, `queryKeys`) et Playwright pour un parcours e2e critique (login → route protégée).

#### 9. Des chaînes de routes sont éparpillées dans 13 fichiers `[CP13]`

- **Emplacement :** `useLogin.ts`, `useRegister.ts`, `useLogout.ts`, `useVerification.ts`, `useOAuthCallback.ts`, `ProtectedRoute.tsx`, `Sidebar.tsx`, `LoginForm.tsx`, `SignupForm.tsx`, `ForgotPasswordForm.tsx`, `ResetPasswordForm.tsx`, `page.tsx`, `verify-account/page.tsx`

```ts
router.push('/dashboard');
router.push('/login');
router.push('/verify-account');
router.push(`/verify-account?email=${encodeURIComponent(variables.email)}`);
```

- **Pourquoi c'est un problème :** les mêmes routes sont codées en dur ~26 fois dans 13 fichiers. Un renommage ou une faute de frappe casse silencieusement à de nombreux endroits, et les routes paramétrées sont construites en ligne.
- **Recommandation :** centraliser dans un module `routes` (map `as const` ou enum), avec des constructeurs pour les routes paramétrées : `ROUTES.verifyAccount(email)`. Importer partout.

### 🟡 S3 — Moyen

#### 10. Le `staleTime: 0` global annule le cache `[CP3]`

- **Emplacement :** `src/providers/ReactQueryProvider.tsx:64`

```ts
queries: { staleTime: 0, gcTime: 5 * 60 * 1000, … }
```

- **Pourquoi c'est un problème :** chaque requête est périmée dès son arrivée et se refait à chaque montage. En tant que valeur par défaut de template de base, chaque consommateur hérite d'un refetch excessif. Points positifs : la création du client compatible SSR (`:79-90`) et le `throwOnError` basé sur la sévérité sont corrects.
- **Recommandation :** définir un `staleTime` par défaut raisonnable (p. ex. 30–60 s) et le surcharger par requête là où la fraîcheur importe.

#### 11. La couche de données serveur de Next.js est totalement contournée `[CP3]`

- **Emplacement :** architectural (`services/*` sur axios + React Query ; aucun cache `fetch` ni configuration de segment de route nulle part)
- **Pourquoi c'est un problème :** aucun `revalidate`, ISR, cache `fetch`, ni `export const dynamic/revalidate` n'est utilisé, même là où les données sont publiques/rendables côté serveur. Le mécanisme de cache du framework est inutilisé.
- **Recommandation :** récupérer les données publiques/pertinentes pour le SEO dans des Server Components avec le cache `fetch`/`revalidate` ; garder React Query pour les données client interactives.

#### 12. Bus d'événements `window` global pour l'état des modales `[CP4]`

- **Emplacement :** `src/lib/utils/eventDispatcher.ts` + `src/lib/shared/useModal.ts:31-44`
- **Pourquoi c'est un problème :** l'ouverture/fermeture des modales passe par `window.dispatchEvent`/`addEventListener` alors que Zustand est déjà dans la stack. C'est non typé au niveau du routage (noms d'événements en chaîne), invisible pour React DevTools, non sûr en SSR (`window`) et contourne le flux de données de React.
- **Recommandation :** modéliser l'état des modales via un petit slice Zustand ou un context React.

#### 13. La même erreur s'affiche deux fois (toast + inline) `[CP6]`

- **Emplacement :** `src/providers/ReactQueryProvider.tsx:41-60` (toast MutationCache) + `src/components/auth/LoginForm.tsx:60-64` (encart inline)
- **Pourquoi c'est un problème :** une erreur de mutation non-AUTH (p. ex. un 422) déclenche à la fois un toast global et un message inline dans le formulaire. Il n'y a pas de source unique de vérité pour l'endroit où une classe d'erreur donnée s'affiche.
- **Recommandation :** décider par catégorie d'erreur — erreurs de champ/validation en inline, tout le reste en toast — et poser `meta.silent` sur les mutations qui affichent leur propre erreur.

#### 14. Des chaînes visibles par l'utilisateur en dur contournent le catalogue i18n `[CP8]`

- **Emplacement :** `src/components/layout/Sidebar.tsx:9-29` (`'Dashboard'`, `'Analytics'`, `'Users'`, `'Settings'`), `src/components/auth/LoginForm.tsx:29,42` (`Email`, `Password`), textes du dashboard
- **Pourquoi c'est un problème :** malgré le système i18n typé, une bonne partie du texte visible est en anglais en dur et ne se traduira pas.
- **Recommandation :** faire passer toutes les chaînes visibles par `useText`/`useTranslations`.

#### 15. Les erreurs de formulaire ne sont pas câblées pour l'accessibilité `[CP9]`

- **Emplacement :** tous les formulaires auth (p. ex. `src/components/auth/LoginForm.tsx:37,57`) — aucun `aria-invalid`/`aria-describedby` nulle part dans `src/components`

```tsx
{
  errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>;
}
```

- **Pourquoi c'est un problème :** le `<p>` d'erreur n'est pas associé au champ, donc les lecteurs d'écran ne l'annoncent pas et le champ n'est pas marqué invalide.
- **Recommandation :** ajouter `aria-invalid={!!errors.email}` sur l'input et `aria-describedby="email-error"` lié à l'`id` du message (plus `role="alert"`).

#### 16. Des types `z.infer` redéclarés dans les composants dupliquent les exports canoniques `[CP12]`

- **Emplacement :** `ForgotPasswordForm.tsx:13`, `SignupForm.tsx:15`, `ResetPasswordForm.tsx:14`

```ts
type ResetPasswordInput = z.infer<typeof resetPasswordSchema>; // authValidations exporte déjà ResetPasswordFormValues
```

- **Pourquoi c'est un problème :** `authValidations.ts:54-58` exporte déjà ces types inférés. Les redéclarer dans les fichiers de vue crée deux noms pour une même forme et dérive au changement de schéma.
- **Recommandation :** importer `ResetPasswordFormValues` etc. depuis `@/lib/validations/authValidations`.

#### 17. Configuration de navigation en ligne dans un composant `[CP12]`

- **Emplacement :** `src/components/layout/Sidebar.tsx:9-29` — tableau `menuItems` (titres + hrefs + icônes)
- **Pourquoi c'est un problème :** des données de navigation statiques (également en anglais en dur, également des chaînes de routes brutes) vivent dans la vue. Cela mélange configuration et rendu et ne peut être réutilisé/localisé.
- **Recommandation :** déplacer vers un module `constants`/`config` avec des titres localisés et des hrefs `ROUTES.*`.

#### 18. Codes de statut HTTP bruts en nombres magiques `[CP13]`

- **Emplacement :** `src/lib/errors/errorClassifier.ts:5,8,14`, `src/core/http/httpClient.ts:97`, `src/lib/api/responseMessages.ts:28`

```ts
if (status === 401 || status === 403) return ErrorCategory.AUTH;
if (error.response?.status !== 401 || original._retry …) …
```

- **Pourquoi c'est un problème :** `401`/`403`/`400`/`500` sont des littéraux répétés ; l'intention n'est pas lisible et un changement n'a pas de source unique.
- **Recommandation :** une enum/const `HttpStatus` (`HttpStatus.UNAUTHORIZED`).

#### 19. Le mapper caste via `Record<string, unknown>` sans validation à l'exécution `[CP11]`

- **Emplacement :** `src/services/auth/mappers/authMapper.ts:7-22`

```ts
id: raw.id as string, email: raw.email as string, …
```

- **Pourquoi c'est un problème :** des données d'API non fiables entrent dans le domaine typé via des assertions `as` ; un changement de forme apparaît sous forme d'`undefined` à un point d'appel quelconque, pas à la frontière. Zod est déjà une dépendance.
- **Recommandation :** valider la réponse de l'API avec un `safeParse` Zod dans le mapper.

#### 20. L'effet d'init de l'auth n'est pas idempotent sous StrictMode `[CP5]`

- **Emplacement :** `src/hooks/auth/useAuthInitializer.ts:11-59`
- **Pourquoi c'est un problème :** l'effet de montage déclenche `authService.me()` sans garde « en cours », donc React StrictMode l'invoque deux fois en dev (deux appels `me()` au démarrage).
- **Recommandation :** garder avec une ref (`if (startedRef.current) return`).

### 🟢 S4 — Faible

#### 21. Dérive structurelle & code mort `[CP1]`

- Double sens de « utils » : `src/lib/utils.ts` **et** `src/lib/utils/` coexistent.
- Shim de ré-export mort : `src/lib/react-query.tsx:1-3` ré-exporte le provider « pour compatibilité ascendante » dans un projet neuf.
- Page stub livrée et routable : `src/app/[locale]/test/page.tsx` → `<div>Test Page</div>`.
- Dérive de nommage : `stores/auth.store.ts` (pointé) vs `services/auth/authService.ts` (camel).
- Hooks répartis entre plusieurs foyers : hooks de fonctionnalité dans `hooks/` mais `useModal`/`useText` dans `lib/shared/`.
- **Recommandation :** regrouper sur un seul foyer `utils`, supprimer le shim et la page de test, choisir une convention de nommage, et garder les hooks sous `hooks/`.

#### 22. Littéral de durée magique `[CP13]`

- **Emplacement :** `src/components/auth/ResetPasswordForm.tsx:37` — `setTimeout(() => router.push('/login'), 2000)`
- **Recommandation :** le nommer (`REDIRECT_DELAY_MS`) dans un module de constantes. (Bon exemple déjà présent : `const TWO_MINUTES = 2 * 60 * 1000` dans `httpClient.ts:67`.)

#### 23. Travail redondant dans l'ErrorBoundary `[CP6]`

- **Emplacement :** `src/components/errors/ErrorBoundary.tsx:33,37` — `classifyError` s'exécute à la fois dans `getDerivedStateFromError` et `componentDidCatch`.
- **Recommandation :** classifier une fois et réutiliser.

#### 24. Clés d'index de tableau (acceptable ici, signalé) `[CP10]`

- **Emplacement :** `dashboard/page.tsx:82,116,139` et `VerificationCodeInput.tsx:79` utilisent `key={i}`.
- **Pourquoi c'est acceptable :** les listes sont statiques et ne sont jamais réordonnées. Signalé seulement pour que le motif ne soit pas copié vers des listes dynamiques. Sinon CP10 est propre : `next/font` utilisé, pas de `<img>` brut, `reactStrictMode: true`, pas de grosses libs client.

---

## Ordre de remédiation recommandé

1. **Corriger le crash (S1 #1)** — ajouter `'use client'` (ou l'API de traductions serveur) à la page de login. Une ligne, débloque la route.
2. **Exactitude du texte visible (S2 #4)** — rendre les messages d'erreur sensibles à la locale et réconcilier les deux helpers.
3. **Posture de sécurité (S2 #5, #6, #7)** — déplacer la garde d'auth côté serveur ; brancher une vraie destination d'erreurs ; cesser de persister les stacks dans le `localStorage`.
4. **SEO (S2 #2, #3)** — changer `localePrefix`, définir `metadataBase`, ajouter `generateMetadata` + sitemap/robots. Correction à plus forte valeur externe une fois l'exactitude traitée.
5. **Correction à effet de levier (S2 #9, S3 #18, S4 #22)** — introduire des constantes `routes` + `HttpStatus` + durées nommées ; ce seul changement nettoie 13 fichiers et sécurise les éditions futures.
6. **Tests (S2 #8)** — mettre en place Vitest + un parcours Playwright ; chaque changement ultérieur devient moins coûteux.
7. **Le reste (S3/S4)** — valeurs par défaut de cache, store des modales, câblage a11y, dédoublonnage de types, nettoyage structurel.

## Compétences à améliorer

- **SEO/métadonnées & modèle serveur de l'App Router** — la lacune récurrente (CP2, CP5, CP7).
- **Discipline i18n** — messages sensibles à la locale et aucune copie en dur (CP8).
- **Hygiène des constantes/enums** — routes, codes de statut, durées à source unique (CP13).
