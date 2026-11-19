# Revue de code backend NestJS

- **Date :** 2026-07-14
- **Réviseur :** Claude (compétence nestjs-backend-review)
- **Périmètre :** dépôt complet sur la branche `develop`
- **Méthode :** cartographie du code → recherche de candidats (ripgrep) → vérification par lecture (contrôleurs, services, guards, filtres, jobs cron, pipeline de logs, i18n, tests) → notation par gravité sur 11 points de contrôle.

## Vue d'ensemble

`nestjs-starter` est un template d'entreprise de très bonne facture. La posture de sécurité est
forte : guard **deny-by-default** (`PermissionsGuard`), rotation de refresh tokens avec détection
de réutilisation, parité de timing anti-énumération sur le login, verrouillage de compte, validation
d'environnement _fail-fast_, `ValidationPipe` avec `whitelist`/`forbidNonWhitelisted`, filtre
d'exception global avec assainissement des en-têtes/corps, et une couverture de tests large
(33 specs unitaires + 8 specs e2e). Aucune faille critique (S1) n'a été trouvée.

Deux thèmes récurrents ressortent, tous deux liés à des capacités **entièrement échafaudées mais
non branchées** :

1. **L'internationalisation est du code mort.** `nestjs-i18n` est configuré, avec des fichiers de
   traduction en/fr complets et un décorateur `I18nLang` — mais **aucun site d'appel** n'existe.
   Tout le texte destiné à l'utilisateur (messages d'exception, messages du filtre Prisma, sujets
   et corps d'emails) est en anglais codé en dur.
2. **Le pipeline de logs n'a pas d'endpoint de consultation.** Les logs sont archivés vers un bucket
   S3 et purgés de la base par un cron, mais il manque l'endpoint sécurisé de streaming/téléchargement
   des logs archivés exigé par le point de contrôle 3.

Le reste est solide, avec quelques réserves de maintenabilité (le `auth.service` de 858 lignes
mérite un découpage et un spec unitaire).

## Tableau récapitulatif des points de contrôle

| #   | Point de contrôle                 |          Statut           | Gravité max |
| --- | --------------------------------- | :-----------------------: | :---------: |
| 1   | Structure du code & modules       |        ✅ Conforme        |     🟢      |
| 2   | Découpage des modules             | ⚠️ Conforme avec réserves |     🟡      |
| 3   | Logs (bucket, endpoint, cron 30j) |      ❌ Non conforme      |     🟡      |
| 4   | Guards & contrôle d'accès         |        ✅ Conforme        |     🟢      |
| 5   | Gestion des erreurs               | ⚠️ Conforme avec réserves |     🟡      |
| 6   | Internationalisation (i18n)       |      ❌ Non conforme      |     🟠      |
| 7   | Performance & N+1                 |        ✅ Conforme        |     🟢      |
| 8   | Complexité, SoC & découplage      | ⚠️ Conforme avec réserves |     🟡      |
| 9   | DRY & KISS                        | ⚠️ Conforme avec réserves |     🟢      |
| 10  | Patterns recommandés              |        ✅ Conforme        |     🟢      |
| 11  | Tests : unitaires & intégration   | ⚠️ Conforme avec réserves |     🟡      |

**Bilan : 4 ✅ / 5 ⚠️ / 2 ❌**

---

## Constats

Aucun constat critique (S1). Classés par gravité décroissante.

### 🟠 Élevé

#### 1. La couche i18n est entièrement échafaudée mais jamais utilisée — tout le texte utilisateur est en anglais codé en dur `[CP6]`

**Emplacement :** `src/app.module.ts:41` (setup), `src/i18n/{en,fr}/*.json`,
`src/common/decorators/i18n-lang.decorator.ts` (décorateur défini, jamais importé),
et tous les sites d'appel manquants dans `src/modules/**` et le filtre d'exception.

```ts
// src/modules/auth/auth.service.ts:103,108,116  — messages codés en dur
throw new UnauthorizedException('Account is disabled');
throw new UnauthorizedException('Please verify your email before logging in');

// src/common/filters/http-exception.filter.ts:215-235 — messages Prisma en anglais figés
P2025: 'The record to update was not found',

// src/modules/email/email.service.ts:242,303,325 — sujets d'emails codés en dur
subject: 'Password Reset Request',
subject: 'Welcome to NestJS Starter',
```

Recherche confirmant l'absence d'usage runtime :

```bash
$ rg -n "I18nService|I18nContext|i18n\.t|\.translate\(" src --glob '!*.spec.ts'
# → aucun résultat (hors définition du décorateur et interfaces de config)
```

**Pourquoi c'est un problème :** le template annonce l'i18n comme fonctionnalité, et un jeu complet
de traductions fr/en (`auth.json`, `common.json`, `email.json`) est maintenu — mais il n'est jamais
lu. Chaque message d'erreur, chaque sujet d'email et chaque modèle Handlebars (`*.hbs`, uniquement
en anglais) part en anglais quelle que soit la locale de l'utilisateur. Les traductions vont dériver
silencieusement du code (elles le font déjà : `auth.json` indique un code de vérification « exactly
5 digits » alors que la longueur par défaut est 6 — voir constat 9). C'est à la fois un défaut de
conception (capacité annoncée non fonctionnelle) et une violation de séparation des responsabilités
(texte figé dans les services).

**Recommandation :**

- Injecter `I18nService` (ou utiliser `I18nContext.current()`) dans les services et le filtre
  d'exception ; remplacer les littéraux par des clés : `throw new UnauthorizedException(i18n.t('auth.login.accountDisabled'))`.
- Centraliser la résolution de locale en **un seul** endroit (le décorateur `I18nLang` déjà présent,
  ou la locale stockée sur le compte pour les emails/SMS asynchrones où il n'y a pas de contexte de
  requête).
- Passer les modèles d'email à une sélection par locale : un `*.hbs` par langue (ou des clés i18n
  interpolées), choisi selon la locale du destinataire ; supprimer les sujets codés en dur.
- Une fois branché, ajouter un test qui rend un email/erreur en `fr` et vérifie la sortie traduite.

---

### 🟡 Moyen

#### 2. Aucun endpoint sécurisé de streaming/téléchargement des logs archivés `[CP3]`

**Emplacement :** absent — aucun contrôleur ne sert les logs. `src/modules/audit/audit.controller.ts`
n'expose que les entrées d'audit en base (pas les archives de logs applicatifs), et
`src/modules/storage/files/files.controller.ts` ne sert que les fichiers utilisateur.

**Pourquoi c'est un problème :** le pipeline de logs archive vers S3
(`src/common/logging/winston.config.ts:61-67`) et purge la table `Log` via
`src/modules/jobs/log-archive.job.ts`, mais il n'existe aucun moyen authentifié et _role-guarded_
pour un administrateur de récupérer/streamer une archive de logs. En incident, l'exploitant doit
accéder au bucket S3 hors bande, ce qui contourne les contrôles d'accès de l'application et la piste
d'audit. Le point de contrôle 3 exige explicitement ce point de terminaison.

**Recommandation :** ajouter un `LogsController` (par ex. `GET /admin/logs/archives` pour lister,
`GET /admin/logs/archives/:key` pour streamer), protégé par `@RequirePermissions('logs:read')`,
renvoyant une URL présignée à courte durée de vie (le `AwsService.getSignedUrl` / provider de
stockage existe déjà) ou un flux direct. Journaliser chaque accès dans l'audit.

#### 3. `auth.service.ts` (858 lignes) mélange 4 sous-domaines distincts `[CP2, CP8]`

**Emplacement :** `src/modules/auth/auth.service.ts` (service le plus volumineux du dépôt).

**Pourquoi c'est un problème :** un seul service porte la session/login, le login OTP, l'inscription
& vérification d'email, et la gestion des mots de passe (reset/change/initial). Ce sont quatre
workflows cohésifs distincts. À 858 lignes, la surface de test augmente et le risque de régression
inter-flux croît à chaque modification.

**Recommandation :** découper en services cohésifs sous `AuthModule` :
`AuthSessionService` (validateForLogin, issueTokens, refresh, logout),
`OtpLoginService` (requestLoginOtp, verifyLoginOtp), `RegistrationService`
(register, verifyEmail\*, resendVerification), `PasswordService` (reset/change).
Le contrôleur reste le point d'entrée unique et délègue.

#### 4. Le service le plus critique — `auth.service.ts` — n'a aucun spec unitaire `[CP11]`

**Emplacement :** `src/modules/auth/auth.service.ts` (pas de `auth.service.spec.ts`).

**Pourquoi c'est un problème :** la couverture globale est excellente (chaque autre service, guard
et pipe a un spec, plus `test/auth.e2e-spec.ts`). Mais la logique la plus sensible en sécurité —
verrouillage après N échecs, plafond de tentatives OTP, détection de réutilisation de refresh token,
parité anti-énumération — n'est prouvée que de bout en bout. Les branches d'erreur (compte
verrouillé, OTP expiré, token révoqué avec chaîne de remplacement) méritent des tests unitaires
avec Prisma mocké.

**Recommandation :** ajouter `auth.service.spec.ts` couvrant chaque branche des méthodes
`validateForLogin`, `verifyLoginOtp`, `refreshTokens` et `applyPasswordChange`.

---

### 🟢 Faible

#### 5. Les archives de logs S3 ne sont jamais purgées (pas de rétention côté bucket) `[CP3]`

**Emplacement :** `src/modules/jobs/log-archive.job.ts:52-60`, `src/modules/jobs/audit-archive.job.ts`.

**Pourquoi c'est un problème :** `LogArchiveJob` supprime bien les lignes en base après archivage,
mais les objets `.jsonl.gz` déposés dans le bucket s'accumulent indéfiniment. Aucune politique de
cycle de vie S3 ni cron de purge du bucket. Coût de stockage croissant et surface de données à
long terme non maîtrisée.

**Recommandation :** configurer une règle de cycle de vie S3 (expiration) sur les préfixes
`archives/logs/` et `archives/audit-logs/`, ou ajouter un cron de purge du bucket ; documenter la
fenêtre de rétention retenue.

#### 6. Les paramètres de route `:id` ne sont pas validés (`ParseUUIDPipe` manquant) `[CP4]`

**Emplacement :** `src/modules/storage/files/files.controller.ts:74,85`,
`src/modules/users/users.controller.ts:75`, `src/modules/admin/**/*.controller.ts` (params `:id`).

```ts
download(@Param('id') id: string) { ... }   // aucune validation de format
```

**Pourquoi c'est un problème :** un `:id` malformé atteint Prisma et remonte via le filtre plutôt
que par un 400 propre et précoce. Faible impact (les guards d'ownership/permissions protègent la
donnée), surtout cosmétique et défensif.

**Recommandation :** `@Param('id', ParseUUIDPipe) id: string` sur les routes portant un id UUID.

#### 7. `throw new Error(...)` dans les services → 500 ; certaines erreurs Prisma mal mappées `[CP5]`

**Emplacement :** `src/modules/aws/aws.service.ts:57,106,139,169,174`,
`src/modules/email/email.service.ts:91,207` ; mapping dans `src/common/filters/http-exception.filter.ts:209-245`.

```ts
throw new Error(`File not found: ${filePath}`);      // aws.service.ts:169 → 500, devrait être 404
P2025: 'The record to update was not found',          // mappé en 400, sémantiquement 404
```

**Pourquoi c'est un problème :** les `Error` nues deviennent des 500. Pour « bucket non configuré »
ou « provider non supporté » (erreurs de configuration/programmation) c'est acceptable, mais
« File not found » est un cas _not found_ qui mériterait un `NotFoundException` (404). De même,
`P2025` (enregistrement introuvable) est mappé en 400 alors que 404 serait plus juste.

**Recommandation :** utiliser des `HttpException` typées pour les cas client (`NotFoundException`
pour File not found) ; mapper `P2025` sur 404 dans le filtre.

#### 8. Duplication mineure & code mort (DRY) `[CP9]`

**Emplacement :** `src/modules/auth/auth.service.ts:564-576`, motifs répétés multi-fichiers.

```ts
// requestPasswordReset : resetUrl construit puis jamais utilisé (sendPasswordResetEmail le reconstruit)
const resetUrl = `${frontendUrl}/reset-password?token=${raw}`;
...
void resetUrl; // built for the template once phase 5 updates the email helper signature
```

- `findFirst({ where: { email, deletedAt: null } })` répété 3× dans `auth.service.ts`.
- Le fallback `configService.get('app.frontendUrl', 'http://localhost:3000')` répété dans
  `auth.service.ts` (×2), `admin-accounts.service.ts`, `email.service.ts` (×3).
- Le clamp de pagination `Math.min(…, Math.max(1, limit))` répété dans users/audit/admin.

**Pourquoi c'est un problème :** faible risque, mais chaque motif dupliqué est un endroit où une
règle peut dériver. Le `resetUrl` mort trompe le lecteur.

**Recommandation :** supprimer le `resetUrl` mort ; extraire un helper `findActiveAccountByEmail`,
un getter `frontendUrl()`, et un utilitaire `clampPagination(page, limit)` partagé.

#### 9. Dérive i18n : le code de vérification est de 6 chiffres, la traduction dit « 5 » `[CP6]`

**Emplacement :** `src/i18n/{fr,en}/auth.json` (`validation.verificationCodeInvalid`) vs
`src/config/configuration.ts:212` (`VERIFICATION_CODE_LENGTH || '6'`).

```json
"verificationCodeInvalid": "Le code de vérification doit être exactement 5 chiffres"
```

**Pourquoi c'est un problème :** preuve concrète que les traductions dérivent déjà du code faute
d'être branchées (voir constat 1). Une fois l'i18n activée, ce message serait faux.

**Recommandation :** corriger le texte (ou l'interpoler avec `{length}`) et brancher l'i18n pour
que ces clés soient réellement rendues.

---

## Points de contrôle conformes (détail bref)

- **CP1 — Structure ✅ :** toute la logique métier est sous `src/modules/` ; `common/` ne contient
  que de l'infrastructure transverse. Les modules `admin/` et `storage/` utilisent des sous-modules
  imbriqués, chacun avec un contrôleur + un service. Alias de chemins utilisés partout.
- **CP4 — Guards & accès ✅ :** `PermissionsGuard` deny-by-default avec table de décision explicite ;
  `OwnershipGuard` + registre de résolveurs pour l'anti-IDOR (fichiers) ; protections super-admin
  dans `admin-accounts.service` ; throttling renforcé sur `/auth` ; refresh token en cookie
  httpOnly/secure/sameSite. `@Public()`+`@CurrentUser()` sur `/auth/login` est intentionnel
  (`LocalAuthGuard` peuple `request.user`).
- **CP7 — Performance ✅ :** tous les `findMany` sur données non bornées sont paginés
  (users, admin, audit) ; les tables de référence (roles, permissions) sont naturellement petites ;
  aucun N+1 en boucle ; index complets dans `prisma/schema.prisma`.
- **CP10 — Patterns ✅ (guidance) :** les effets de bord post-commit (email, audit) sont bien
  dispatchés **après** les transactions, pas dedans. Amélioration possible : remplacer le couplage
  direct `authService → auditService`/`emailService` par des **événements de domaine**
  (`EventEmitter2` / `@OnEvent`) ou un **outbox** persistant, pour découpler les flux d'écriture des
  notifications et fiabiliser les retries.

---

## Ordre de remédiation recommandé

1. **Brancher l'i18n (constat 1, + 9).** C'est la correction à plus fort effet de levier : elle
   rend fonctionnelle une capacité annoncée et supprime le texte figé dans les services. Corriger
   la dérive « 5 chiffres » au passage.
2. **Ajouter l'endpoint sécurisé de consultation des logs (constat 2)** et une rétention de bucket
   (constat 5) — complète le pipeline de logs (CP3).
3. **Ajouter `auth.service.spec.ts` (constat 4)** avant de refactorer, pour verrouiller le
   comportement.
4. **Découper `auth.service` (constat 3)** une fois le filet de tests en place.
5. **Nettoyages (constats 6, 7, 8) :** `ParseUUIDPipe`, exceptions typées / mapping P2025, et
   déduplication + suppression du `resetUrl` mort.

## Compétences à renforcer

- **i18n de bout en bout** dans NestJS (résolution de locale runtime, emails localisés).
- **Découpage de services** (modules cohésifs, événements de domaine).
- **Tests unitaires des chemins de sécurité** (branches d'erreur, pas seulement le happy path).

---

> Note : `docs/` **n'est pas** ignoré par git (seuls `logs`, `.env*` le sont), donc ces deux
> fichiers de revue seront commitables — supprimez-les si vous préférez les garder hors du dépôt.
> La version anglaise 1:1 est disponible dans `docs/code-review-2026-07-14.en.md`.
