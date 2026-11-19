# Revue de code — nestjs-starter

- **Date :** 2026-07-24
- **Réviseur :** Claude (skill nestjs-backend-review)
- **Périmètre :** dépôt complet, branche `develop`
- **Méthode :** cartographie du code, recherche de candidats par motifs, puis lecture et
  raisonnement sur chaque candidat (preuve `fichier:ligne`) ; traçage bout-en-bout des flux
  d'authentification, de rafraîchissement de jeton, de réinitialisation de mot de passe et de
  modification d'une ressource possédée.

---

## Vue d'ensemble

Le socle est **solide et mûr** : décomposition en modules claire, RBAC re-résolu à chaque requête
(révocation immédiate), garde de permissions en _deny-by-default_, rotation de refresh token
atomique avec détection de rejeu/vol, filtre d'exception global à corps de réponse cohérent, i18n
centralisée, pipeline de logs avec archivage S3 + crons de rétention, et une suite de tests qui
exerce de la **vraie logique** (pas des mocks de mocks) avec une couverture e2e des flux critiques.

Les problèmes trouvés ne sont pas des failles d'architecture mais des **fuites de cohérence** :
duplication d'abstractions (deux clients S3, deux traducteurs d'erreurs Prisma, un fichier
utilitaire mort), une **rédaction/sanitisation des logs incomplète** qui laisse passer des mots de
passe et des OTP en clair, des **corps de courriels/SMS figés en anglais** alors que seul le sujet
est traduit, et quelques services multi-responsabilités. Aucune trouvaille S1 (critique
exploitable) ; l'essentiel est S2/S3 et se corrige couche par couche.

Thèmes récurrents : (1) **DRY** — plusieurs sources de vérité divergentes ; (2) **cohérence de la
sanitisation et de l'i18n** — la bonne machinerie existe mais n'est pas appliquée partout ; (3)
**séparation des responsabilités** dans `UsersService` et `EmailService`.

---

## Tableau récapitulatif des points de contrôle

| #   | Point de contrôle                               |          Statut           | Gravité max |
| --- | ----------------------------------------------- | :-----------------------: | :---------: |
| 1   | Structure du code & modules                     | ⚠️ Conforme avec réserves |     🟡      |
| 2   | Découpage des modules                           |      ❌ Non conforme      |     🟠      |
| 3   | Logs (bucket, endpoint, cron 30j)               |      ❌ Non conforme      |     🟠      |
| 4   | Gardes & contrôle d'accès                       | ⚠️ Conforme avec réserves |     🟢      |
| 5   | Gestion des erreurs, codes HTTP & logs d'erreur |      ❌ Non conforme      |     🟠      |
| 6   | Internationalisation (i18n)                     |      ❌ Non conforme      |     🟠      |
| 7   | Performance & N+1                               | ⚠️ Conforme avec réserves |     🟡      |
| 8   | Complexité, SoC & découplage                    | ⚠️ Conforme avec réserves |     🟡      |
| 9   | DRY & KISS                                      |      ❌ Non conforme      |     🟠      |
| 10  | Patterns recommandés                            | ⚠️ Conforme avec réserves |     🟡      |
| 11  | Tests unitaires & intégration                   | ⚠️ Conforme avec réserves |     🟡      |

**Bilan : 0 ✅ / 6 ⚠️ / 5 ❌**

> Les 5 « Non conforme » sont tous portés par une seule trouvaille S2 chacun ; aucun n'est
> structurel. Les fondations (RBAC, gardes, rotation de jeton, filtre global, crons de rétention)
> sont saines.

---

## Trouvailles — gravité S2 (Élevé)

### 1. [CP5] Mots de passe et codes OTP écrits en clair dans les logs

**Emplacement :** `src/common/filters/http-exception.filter.ts:149-165`

```ts
const sensitiveFields = ['password', 'token', 'secret', 'apiKey', 'creditCard'];
for (const field of sensitiveFields) {
  if (field in sanitized) {
    sanitized[field] = '[REDACTED]';
  }
}
```

**Pourquoi c'est un problème :** la rédaction se fait par **clé exacte**. Elle rate `newPassword`,
`currentPassword` (flux change-password / reset-password / change-initial-password) et `code`
(vérification OTP / e-mail). Or `logWithMeta` s'exécute pour **chaque** exception, y compris un 400
de `ValidationPipe` sur un mot de passe faible : une requête `reset-password` ou `change-password`
en échec journalise donc le mot de passe en clair ; un `verify-otp` en échec journalise l'OTP. Ces
données atterrissent dans Winston, la base et le bucket S3 distant.

**Recommandation :** faire correspondre les clés sensibles de façon **insensible à la casse et par
sous-chaîne** (`password`, `token`, `secret`) et ajouter `code`, `otp`, `newPassword`,
`currentPassword`, `refreshToken`. Idéalement centraliser cette rédaction dans un `format` Winston
appliqué dans `winston.config.ts`, afin qu'elle couvre aussi les logs hors filtre.

### 2. [CP3] Aucune couche de rédaction/sanitisation des logs ; l'URL complète (avec query string) est journalisée

**Emplacement :** `src/common/interceptors/logging.interceptor.ts:21-27` → `src/common/logging/logger.service.ts:77-92`

**Pourquoi c'est un problème :** aucun nettoyage n'existe dans le pipeline de logs applicatifs.
`logHttpRequest` journalise l'`url` telle quelle, `db-transport.ts:39-47` et `winston.config.ts`
sérialisent le meta en JSON sans filtre. Tout jeton/OTP/valeur de reset transporté en query string
(`?token=`, `?code=`) est persisté sur fichier, en base et expédié vers S3 sans masquage.

**Recommandation :** ajouter une étape de rédaction (liste blanche de clés ou regex retirant
`password|token|otp|secret|authorization` des URL et du meta) dans `LoggerService` ou via un
`format` Winston ; retirer la query string de l'URL journalisée dans `logHttpRequest`. Cette
correction et la trouvaille n°1 partagent la même solution : une seule fonction de rédaction
centralisée.

### 3. [CP2 / CP9] Deux abstractions S3 parallèles et deux chemins d'archivage des logs

**Emplacement :** `src/modules/aws/aws.service.ts` (203 lignes) vs `src/modules/storage/providers/s3-storage.provider.ts`

**Pourquoi c'est un problème :** les deux enrobent le SDK S3. L'abstraction propre à jeton d'DI
(`STORAGE_PROVIDER` / `StorageProvider`) est utilisée par `files.service.ts:36` et
`jobs/log-archive.job.ts:17,55`. `AwsService` n'est utilisé **que** par `winston.config.ts:8,61-65`.
Résultat : les logs partent vers S3 par **deux voies** (le transport Winston via `AwsService`, plus
`log-archive.job` via `StorageProvider`), au travers de deux clients/configs S3 indépendants —
double maintenance, uploads redondants, et `AwsService` contourne la couture standardisée dans le
reste de l'app.

**Recommandation :** converger vers `StorageProvider`. Faire passer l'upload S3 de Winston par le
module storage (ou supprimer carrément cet upload puisque `log-archive.job` couvre déjà
l'archivage), puis supprimer `modules/aws`.

### 4. [CP1 / CP9] Fichier utilitaire mort qui duplique la traduction d'erreurs Prisma du filtre

**Emplacement :** `src/common/utils/prisma-error-handler.util.ts` (tout le fichier, lignes 12-38)

**Pourquoi c'est un problème :** `rg -n "prisma-error-handler" src` ne renvoie que son propre test —
le fichier n'est **importé nulle part**. Il ré-implémente le mapping P2002/P2025/P2003/P2014 déjà
présent — avec des messages et codes HTTP **différents** — dans `http-exception.filter.ts:170-256`.
Deux sources de vérité divergentes, dont une morte. La branche `default:` de l'util renvoie aussi
`` `Database error: ${error.message}` `` au client (fuite de détail interne), ce qui serait un
problème CP5 si le fichier était branché.

**Recommandation :** supprimer l'util (et son spec). Le `AllExceptionsFilter` global est le seul et
bon endroit pour traduire les erreurs Prisma ; les services doivent laisser remonter les erreurs
Prisma.

### 5. [CP6] Corps des courriels/SMS figés en anglais ; seuls les sujets sont traduits

**Emplacement :** `src/modules/email/templates/*.hbs` (ex. `login-otp.hbs:2,7,76-88`) ; `src/modules/sms/sms.types.ts`

```html
<html lang="en">
  <title>Your sign-in code</title>
  <h1>Your sign-in code{{#if userName}}, {{userName}}{{/if}}</h1>
  <p>Enter this code on the sign-in page to access your account.</p>
</html>
```

**Pourquoi c'est un problème :** `email.service.ts` ne traduit que le `subject`
(`t('email.loginOtp.subject', …)`, lignes 243, 265, 287, 306, 326) ; le corps `.hbs` est unique et
figé en anglais (aucune variante `fr`). Un destinataire francophone reçoit donc un sujet en français
et un corps en anglais. Les corps de SMS sont construits par les appelants sans i18n du tout
(`sms.types.ts` ne porte qu'un `body: string`). Le point de contrôle exige des gabarits
notification/mail/SMS localisés.

**Recommandation :** rendre les corps via l'i18n — soit des gabarits par locale
(`login-otp.en.hbs` / `login-otp.fr.hbs` résolus selon la locale de l'appelant), soit déplacer les
chaînes de corps dans les namespaces i18n `email.*` et les interpoler. Passer une `lang` résolue à
`sendEmail`/`compileTemplate` au lieu de dépendre de `I18nContext.current()`, souvent vide pour les
courriels émis depuis des flux de fond.

---

## Trouvailles — gravité S3 (Moyen)

### 6. [CP5] Messages d'erreur internes renvoyés au client pour les erreurs non-HTTP

**Emplacement :** `src/common/filters/http-exception.filter.ts:75-78`

```ts
} else if (exception instanceof Error) {
  status = HttpStatus.INTERNAL_SERVER_ERROR;
  message = exception.message;   // message interne brut renvoyé au client
```

**Pourquoi c'est un problème :** tout `throw new Error(...)`, `TypeError` ou erreur de driver/lib
voit son message brut sérialisé dans le corps de la 500 (`errorResponse.message`, ligne 90),
exposant chemins internes, fragments de requête ou détails de config.

**Recommandation :** pour la branche `Error` générique, renvoyer un message opaque fixe
(`t('common.errors.internal', 'Internal server error')`) au client, tout en conservant
`exception.message`/stack uniquement dans les logs serveur (déjà fait ligne 102).

### 7. [CP6] Chaînes anglaises figées dans les exceptions des services (pas de `t()`)

**Emplacement :** `src/modules/users/users.service.ts:63,127,133,137,269,271,274,283,306,311` ;
`src/modules/roles/roles.service.ts:28,37,60,63,78,85,103` ;
`src/modules/permissions/permissions.service.ts:23,28,42` ; `src/modules/logs/logs.service.ts:40`

**Pourquoi c'est un problème :** `auth-session.service.ts` enveloppe correctement chaque message
utilisateur dans `t('auth.login.…', …)`, mais ces services lèvent de l'anglais brut. La machinerie
de résolution et de repli (`translate.util.ts`, `i18n-lang.decorator.ts`, `I18nModule.forRoot`) est
solide et centralisée — elle n'est simplement pas appliquée de façon cohérente.

**Recommandation :** router tous les messages d'exception destinés à l'utilisateur via
`t('…', 'fallback')` et ajouter les clés dans `src/i18n/{en,fr}/common.json`.

### 8. [CP3] L'identifiant de corrélation est généré mais jamais attaché aux logs

**Emplacement :** `src/common/middleware/request-context.middleware.ts:21-26` → `logging.interceptor.ts`

**Pourquoi c'est un problème :** le middleware pose `req.requestId` et l'en-tête `X-Request-Id`,
mais l'intercepteur ne lit jamais `requestId` et `logHttpRequest` ne journalise que
`method/url/status/userId`. Les logs ne peuvent donc pas être corrélés à une requête/trace.

**Recommandation :** passer `request.requestId` dans le meta de `logHttpRequest` et idéalement le
propager via `AsyncLocalStorage` pour que les logs des services en aval le portent aussi.

### 9. [CP7] `findMany` non borné (sans `take`/pagination) sur des endpoints de liste

**Emplacement :** `src/modules/roles/roles.service.ts:15-21` ; `src/modules/permissions/permissions.service.ts:14-18`

**Pourquoi c'est un problème :** `roles.list()` renvoie tous les rôles avec leurs permissions
imbriquées, `permissions.list()` renvoie toutes les permissions — sans pagination. Les lectures non
bornées croissent avec la table ; la liste de rôles déclenche en plus une jointure imbriquée par
rôle.

**Recommandation :** ajouter `clampPagination` + `take`/`skip` + `count`, comme déjà fait dans
`users.service.ts:94-119` et `audit.service.ts:65-90`.

### 10. [CP7] Le graphe RBAC profond est re-requêté à chaque requête authentifiée, sans cache

**Emplacement :** `jwt.strategy.ts:29-31` → `auth-session.service.ts:104-110` → `auth-support.service.ts:58-92`

**Pourquoi c'est un problème :** chaque requête exécute un `account.findFirst` avec un `include`
imbriqué sur 3 niveaux (`accountRoles → role → permissions → permission`) sur le chemin chaud de
tout le trafic authentifié. C'est **intentionnel** (« re-résolu pour une révocation immédiate ») et
c'est une seule requête (pas un N+1 classique), mais sans cache court c'est le coût principal par
requête.

**Recommandation :** ajouter un cache à TTL court (30–60 s) indexé par id de compte, ou embarquer
rôles/permissions dans le jeton d'accès en les re-validant au refresh (compromis
immédiateté/charge).

### 11. [CP8 / CP2] `UsersService` est un service multi-responsabilités

**Emplacement :** `src/modules/users/users.service.ts` (379 lignes)

**Pourquoi c'est un problème :** une seule classe regroupe le self-service profil, le CRUD/cycle de
vie admin, l'autorisation d'assignation de rôles, l'**orchestration d'e-mail** d'invitation dans
`create()` (181-212) et un **générateur de mot de passe** autonome (346-379). De plus, la même garde
SUPER_ADMIN est copiée-collée 4 fois (lignes 132, 223, 270, 284, + une 5ᵉ variante 308-312) :

```ts
if (account.kind === AccountKind.SUPER_ADMIN && actor.kind !== AccountKind.SUPER_ADMIN) {
  throw new ForbiddenException('Only super admins can ... another super admin');
```

**Recommandation :** séparer le self-service (`ProfileService`) de l'`AdminUsersService` ; extraire
le générateur de mot de passe vers `common/utils/` ; extraire un helper privé
`assertCanManage(target, actor)` remplaçant les 4 contrôles dupliqués.

### 12. [CP8] `EmailService` mêle transport, templating et catalogue d'e-mails

**Emplacement :** `src/modules/email/email.service.ts` (353 lignes)

**Pourquoi c'est un problème :** trois responsabilités dans une classe — provisionnement du
transport (switch smtp/ses/sendgrid, 45-107), moteur Handlebars (compile/cache/helpers, 38-40 /
196-229) et catalogue métier des e-mails. De plus, plusieurs `catch (error)` utilisent
`error.message`/`error.stack` sur un `error` implicitement `any` (ex. 101, 185, 222-227).

**Recommandation :** extraire un `TemplateRenderer` (compile/cache) et une fabrique de transport
(jeton `EMAIL_TRANSPORT`, une classe par provider), laissant `EmailService` comme catalogue métier
fin. Typer les `catch` en `error: unknown` puis affiner.

### 13. [CP3] `custom-exceptions.ts` masque les exceptions natives de NestJS (mêmes noms)

**Emplacement :** `src/common/exceptions/custom-exceptions.ts:1-119`

**Pourquoi c'est un problème :** le fichier redéfinit `UnauthorizedException`, `ForbiddenException`,
`NotFoundException`, `ConflictException`, `BadRequestException`, etc. — des noms déjà présents dans
`@nestjs/common`, importés dans ~68 fichiers. Un `import` accidentel depuis `@nestjs/common`
produirait silencieusement un corps de réponse différent. Incohérence interne aussi :
`BadRequestException` pose `errorCode` là où les autres posent `error`.

**Recommandation :** soit (a) garder les exceptions natives et laisser `AllExceptionsFilter`
normaliser le corps (il inspecte déjà `errorCode`/`error`), soit (b) renommer les classes custom
(ex. `AppNotFoundException`) pour lever l'ambiguïté.

### 14. [CP10] Le journal d'audit est un dispatch d'événements manuel, couplé à chaque écriture

**Emplacement :** `registration.service.ts:66` ; `auth-session.service.ts:47,55,119,241` ;
`otp-login.service.ts:107,129` ; `password.service.ts:50,109,177` ; + `audit.interceptor.ts`

**Pourquoi c'est un problème :** chaque service métier injecte `AuditService` et appelle
`auditService.log(...)` en ligne à chaque changement d'état — un dispatch manuel N-vers-1 éparpillé.
Les deux mécanismes (appels en ligne + intercepteur) se chevauchent et divergent. Ajouter une
réaction transverse (notif, métriques) impose de ré-éditer chaque service.

**Recommandation (pattern) :** introduire des **événements de domaine** via
`@nestjs/event-emitter`. Les services émettent `account.registered`, `login.failed`,
`password.changed`… ; un unique `AuditListener` traduit les événements en lignes. Garder
l'intercepteur pour les seuls cas CRUD-HTTP purs.

### 15. [CP10] Audit + e-mail exécutés hors transaction, sans durabilité (besoin d'un outbox)

**Emplacement :** `registration.service.ts:48-75` ; `audit.service.ts:41-63`

**Pourquoi c'est un problème :** compte/profil/rôle sont committés dans `$transaction`, puis l'envoi
de vérification et `auditService.log` s'exécutent **après** le commit ; `audit.service.log` avale
toute erreur (« perdre la ligne d'audit ne doit pas casser la requête »). Si le process meurt entre
le commit et le travail post-commit, la ligne d'audit de sécurité est silencieusement perdue et
l'e-mail jamais envoyé, sans retry — lacune de conformité pour une piste d'audit.

**Recommandation (pattern) :** **outbox transactionnel** — écrire une ligne `outbox` dans la même
`$transaction` que la création du compte ; un relais publie ensuite vers la table d'audit et le
mailer (livraison at-least-once au lieu de best-effort).

### 16. [CP10] Envoi e-mail/SMS en fire-and-forget, échec seulement logué, sans file/retry

**Emplacement :** `registration.service.ts:183-189` ; `otp-login.service.ts:81-101` ; `password.service.ts:63-69`

**Pourquoi c'est un problème :** chaque envoi fait `if (!result.success) this.logger.error(...)`
puis continue — un aléa SMTP/Twilio transitoire bloque définitivement l'utilisateur (pas de
vérification, pas de reset, pas d'OTP). Aucune dépendance de file (`bull`/`bullmq`) présente.

**Recommandation (pattern) :** **file + worker** (BullMQ) pour le mail/SMS sortant, avec
retry + backoff + dead-letter. Se combine naturellement avec l'outbox ci-dessus.

### 17. [CP11] Aucun seuil de couverture imposé — la « couverture honnête » est invérifiable

**Emplacement :** `package.json:121-149`

**Pourquoi c'est un problème :** la config Jest a `collectCoverageFrom: ["**/*.(t|j)s"]` mais
**aucun `coverageThreshold`**, et le glob n'est pas restreint (il inclut `*.module.ts`, `dto`,
`main.ts`, code généré), gonflant/bruitant le dénominateur. La CI ne peut pas échouer sur une
régression de couverture.

**Recommandation :** ajouter un plancher `coverageThreshold.global` et restreindre
`collectCoverageFrom` (exclure `**/*.module.ts`, `**/*.dto.ts`, `**/__tests__/**`, `main.ts`,
`**/*.spec.ts`).

---

## Trouvailles — gravité S4 (Faible)

### 18. [CP4] Pas de `trust proxy` ; throttle et IP d'audit basés sur le proxy

**Emplacement :** `src/main.ts:14-37`

**Pourquoi c'est un problème :** derrière un reverse-proxy/LB, `req.ip` est l'adresse du proxy pour
tous les clients. Le throttle auth (10/60 s) devient un seau partagé (les utilisateurs légitimes se
verrouillent mutuellement) et l'IP enregistrée en audit/refresh-token (`auth.controller.ts:349`) est
inutile.

**Recommandation :** configurer un nombre de sauts de proxy de confiance explicite
(`app.set('trust proxy', 1)` ou la valeur correcte du déploiement). Ne pas mettre `true`
aveuglément (cela autoriserait un contournement du throttle par spoofing de `X-Forwarded-For`).

### 19. [CP5] Erreurs Prisma de classe serveur signalées en 400

**Emplacement :** `src/common/filters/http-exception.filter.ts:210-256`

**Pourquoi c'est un problème :** toute erreur Prisma connue hors P2002/P2025 est mappée en
`BAD_REQUEST` (ligne 251), y compris P2021 (table manquante), P2022 (colonne manquante), P2024
(timeout de pool), P2010 (requête brute échouée). Ce sont des fautes serveur : elles devraient être
500 (et remontées à Sentry via la branche `status >= 500`, ligne 129), pas 400.

**Recommandation :** classer les codes d'infrastructure (P2010, P2021, P2022, P2023, P2024, P2026)
en 500 ; garder les codes de vraie saisie client (P2000, P2003, P2011, P2012, P2013) en 400.

### 20. [CP9] Entrée morte dans la map d'erreurs Prisma

**Emplacement :** `src/common/filters/http-exception.filter.ts:216-221` vs `:243`

**Pourquoi c'est un problème :** la branche P2025 fait un retour anticipé (404) ligne 216, mais la
map `errorMessages` contient toujours `P2025: 'The record to update was not found'` (ligne 243),
désormais inatteignable.

**Recommandation :** retirer l'entrée `P2025` de la map.

### 21. [CP9] Valeur par défaut `http://localhost:3000` répétée dans le code

**Emplacement :** `email.service.ts` ×3 (239, 284, 308) ; `configuration.ts` ×2 ;
`users.service.ts:183` ; `auth-support.service.ts:40`

**Pourquoi c'est un problème :** le module auth a centralisé cela dans
`AuthSupportService.frontendUrl()`, mais `UsersService` et `EmailService` re-figent le littéral.

**Recommandation :** lire `app.frontendUrl` une seule fois (le défaut existe déjà dans
`configuration.ts:164`) et supprimer les `|| 'http://localhost:3000'` sur les sites d'appel.

### 22. [CP4] Commentaire de `MustChangePasswordGuard` incohérent avec l'ordre réel

**Emplacement :** `src/modules/auth/guards/must-change-password.guard.ts:10-13`

**Pourquoi c'est un problème :** le commentaire dit « s'exécute APRÈS JwtAuthGuard et
PermissionsGuard », mais l'ordre d'enregistrement le fait tourner avant `PermissionsGuard`. Aucun
impact de sécurité (il ne dépend que de `request.user` et renvoie `true` sans user), mais le
commentaire est trompeur.

**Recommandation :** corriger le commentaire, ou déplacer l'enregistrement dans `AuthzModule` après
`PermissionsGuard` si l'ordre documenté est souhaité.

### 23. [CP3] Usage de `console.*` au lieu du logger du framework

**Emplacement :** `db-transport.ts:51` ; `winston.config.ts:65` ; `sentry.config.ts:11,16,22,26,51,76` ; `main.ts:176`

**Pourquoi c'est un problème :** le point de contrôle exige le logger framework. Les cas
db-transport/winston sont partiellement défendables (éviter une boucle de log / logger pas encore
construit), mais `sentry.config.ts` et le bootstrap `main.ts` devraient utiliser le logger
Nest/Winston.

**Recommandation :** utiliser le logger Nest/Winston dans `sentry.config.ts` et `main.ts` ; pour les
deux points internes au logging, ne garder `console` qu'en dernier recours et commenter pourquoi.

### 24. [CP10] Pattern Strategy : SMS bon, storage dégénéré

**Emplacement :** `sms.module.ts:22-40` (bon) vs `storage.module.ts:16-28`

**Pourquoi c'est un problème :** SMS implémente bien la stratégie (jeton `SMS_PROVIDER`, sélection
par env, impl Twilio + fallback `null-sms.provider.ts`). Storage reprend la forme mais n'expose
qu'un cas `s3` qui `throw` sinon, avec un commentaire prétendant que « local / cloudinary / azure
sont des drop-ins » inexistants, sans fallback null/local.

**Recommandation :** élaguer le commentaire aspirational, ou fournir un `local`/`null` provider.

### 25. [CP11] Failles de configuration de test

**Emplacement :** `package.json:132-134` ; `test/jest-e2e.json:9-11` ; script `test:e2e`

**Pourquoi c'est un problème :** (a) `isolatedModules: true` + `diagnostics: false` : les erreurs de
type ne font pas échouer les tests (la justesse repose uniquement sur le script `typecheck` séparé) ;
(b) `test:e2e` utilise `--passWithNoTests` : si le testRegex e2e cesse de matcher, la suite passe au
vert avec zéro test.

**Recommandation :** garantir que `npm run typecheck` est une porte CI obligatoire ; retirer
`--passWithNoTests` de l'e2e ou imposer un nombre minimal de tests.

### 26. [CP11] Détection de rejeu du refresh token couverte seulement en unitaire

**Emplacement :** `auth-session.service.spec.ts:193` ; `test/auth.e2e-spec.ts`

**Pourquoi c'est un problème :** la branche vol/revoke-all est testée en unitaire mais l'e2e
s'arrête à rotation + revocation-au-logout ; il ne rejoue jamais un cookie tourné pour prouver la
révocation de tout le compte via le vrai chemin HTTP + DB.

**Recommandation :** ajouter un cas e2e — tourner une fois, re-présenter l'ancien cookie de refresh,
vérifier le 401 et la révocation de toutes les sessions.

---

## Points vérifiés et corrects (aucune action)

- **Deny-by-default réel** : `PermissionsGuard` refuse toute route sans métadonnée d'autorisation
  (`permissions.guard.ts:72-76`). `JwtAuthGuard` global enregistré avant les gardes authz.
- **Hygiène `@Public()`** : chaque `@Public()` est sur un endpoint réellement pré-auth
  (login/register/refresh/verify/reset/otp, health). Aucune route admin/données exposée par erreur.
- **Toutes les surfaces admin sont explicitement gardées** (users, roles, permissions, logs, audit).
- **IDOR / ownership** correctement appliqué pour les fichiers : `@CheckOwnership` +
  `OwnershipGuard` → 404 si absent, 403 si non-propriétaire ; resolver manquant = 500, jamais
  silent-allow (`ownership.guard.ts:57-65`).
- **Rotation de refresh token atomique** + détection de rejeu/vol révoquant toutes les sessions
  (`auth-session.service.ts:137-216`). **Reset mot de passe** mono-usage/expiration + révocation des
  refresh tokens. **OTP** plafonné à 5 tentatives + expiration. **Parité de timing** anti-énumération
  au login (dummy bcrypt hash).
- **Filtre d'exception global unique** à corps cohérent (`statusCode/timestamp/path/method/message/
errorCode/requestId`), stack traces limitées au dev.
- **Pipeline de logs** : upload S3 des fichiers tournés (`winston.config.ts:61-66`), endpoint de
  téléchargement sécurisé (permission `logs:read`, URL présignée 300 s, préfixe validé), crons
  d'archivage + purge > 30 j avec colonnes indexées.
- **Tests** : specs unitaires exerçant de la vraie logique (branches réelles), e2e couvrant
  register → verify → login → refresh → logout → change-password → OTP → reset + lockout, et les
  chemins 403 RBAC + 403/404 ownership.
- **Résolveur i18n central + repli sûr** (`translate.util.ts:16-27`, `I18nModule.forRoot`).

---

## Ordre de remédiation recommandé

Sécurité et intégrité des données d'abord, puis par effet de levier (corriger la couche qui rend les
corrections suivantes moins chères) :

1. **Rédaction des secrets dans les logs** (trouvailles 1 + 2, CP5/CP3) — une seule fonction de
   rédaction centralisée règle les deux ; priorité car des secrets sont déjà persistés.
2. **Message opaque sur les 500 génériques** (6) et **classification 400/500 des erreurs Prisma**
   (19) — arrête la fuite d'internes et réaligne le monitoring Sentry.
3. **Supprimer l'util Prisma mort** (4) et **converger les deux clients S3 sur `StorageProvider`**
   (3) — supprime les sources de vérité divergentes ; à faire avant tout refactor de logs/erreurs.
4. **i18n des corps mail/SMS** (5) et **des exceptions de services** (7) — même mécanisme `t()`
   étendu partout.
5. **Séparer `UsersService` / `EmailService`** (11, 12) et **factoriser la garde SUPER_ADMIN** —
   réduit la surface des trouvailles CP8/CP2 et fiabilise les évolutions.
6. **Corrélation des logs** (8), **pagination des listes roles/permissions** (9), **cache RBAC court**
   (10) — performance et observabilité.
7. **Patterns** : événements de domaine + outbox + file mail/SMS (14, 15, 16) — chantier structurant
   à planifier, pas urgent.
8. **Durcissements** : `trust proxy` (18), seuil de couverture (17), portes CI typecheck/e2e (25),
   e2e rejeu refresh (26), nettoyages divers (13, 20, 21, 22, 23, 24).

---

## Compétences à renforcer (optionnel)

- **Sanitisation transverse** : centraliser la rédaction dans un `format` Winston plutôt que dans le
  filtre — pattern « logging pipeline » plutôt que défensif au cas par cas.
- **Une seule source de vérité** : réflexe DRY sur les abstractions (S3, erreurs Prisma, URL front).
- **i18n bout-en-bout** : couvrir corps de gabarits et exceptions de services, pas seulement les
  sujets et le module auth.
- **Patterns événementiels** : événements de domaine + outbox + file pour découpler les effets de
  bord (audit, mail) du chemin métier.
