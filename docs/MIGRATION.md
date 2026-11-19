# Migration NestJS → Next.js full-stack — rapport

Migration terminée le 19/11/2026. L'application HexaTrace est désormais **une seule
application Next.js 16** (`frontend/`), déployable sur Vercel, sans backend séparé.
Fonctionnalités, règles métier, permissions, données et sécurité sont **équivalentes**
à l'ancien backend NestJS ; les écarts volontaires sont listés au § 11.

## 1. Architecture initiale

- `backend/` : NestJS 11, Express 5, Prisma 7 / PostgreSQL, 30 modules, **179 endpoints**
  (182 décorateurs) sous `/api/v1`, Passport (JWT + local), class-validator, Helmet, CORS,
  `@nestjs/throttler` en mémoire, EventEmitter, `@nestjs/schedule` (11 tâches), Terminus,
  Swagger (`/docs`), Winston (fichiers + base), Sentry, nestjs-i18n, Multer, S3 / stockage local,
  SMTP/SES/SendGrid, Twilio. Process Node permanent (Docker + nginx).
- `frontend/` : Next.js 16 (App Router), appelle l'API sur `http://localhost:3001/api/v1` (axios).

## 2. Nouvelle architecture

```text
frontend/
├── src/app/                     pages (inchangées) + API
│   ├── api/v1/**/route.ts       179 route handlers (un fichier par chemin)
│   ├── api/cron/[job]/route.ts  tâches planifiées (Vercel Cron)
│   ├── api/[...path]/route.ts   404 « Cannot <METHOD> <path> » comme NestJS
│   ├── docs, docs-json          Swagger UI + document OpenAPI
├── src/server/                  code serveur uniquement
│   ├── http/                    route() : contexte, limite de requêtes, guards, upload,
│   │                            validation, audit, erreurs, en-têtes Helmet, cookies, pipes
│   ├── auth/                    guards NestJS portés (ordre mesuré sur l'app NestJS), login local
│   ├── core/                    injection de dépendances, événements, crons, JWT, stockage partagé (Redis)
│   ├── config/                  configuration + validation d'environnement (inchangées)
│   ├── modules/<module>/        services métier, DTO, intégrations (copiés du backend)
│   ├── jobs/                    exécution des tâches (Vercel Cron / planificateur local)
│   ├── openapi/                 documentation /docs
│   ├── monitoring/, logging/, i18n/, db/
├── src/proxy.ts                 langue des pages + CORS de l'API
├── src/instrumentation.ts       démarrage : Sentry, planificateur hors Vercel
├── prisma/                      schéma, 20 migrations (historique inchangé), seeds
├── test/e2e/                    113 tests de bout en bout de l'API (ex-backend)
├── test/smoke/                  parcours réel sur un serveur lancé
└── vercel.json                  11 crons
```

**Méthode de portage** : la logique métier est **copiée, pas réécrite**. 127 fichiers (services,
DTO, utilitaires) ont été copiés tels quels ; seuls les imports NestJS ont été remplacés par
de petits équivalents (`server/core/nest.ts`, `di.ts`, `events.ts`, `cron.ts`, `jwt.ts`,
`openapi/decorators.ts`). Les DTO class-validator et leurs messages sont **identiques**.
Les contrôleurs sont devenus des route handlers déclaratifs (`route({ … })`).

**Pipeline d'une requête** (même ordre que NestJS, vérifié en interrogeant l'app NestJS) :
lecture du corps (1 Mo) → limite de requêtes → JWT → mot de passe initial → IP des
super-admins → re-confirmation (step-up) → permissions → propriété → feature flag →
garde de route (login) → [audit : upload → pipes → validation DTO → handler] →
réponse (201 POST / 200 / @HttpCode) → logs, requête lente, métrique Sentry.

## 3. Fonctionnalités migrées

Toutes : authentification complète (mot de passe, OTP e-mail/SMS, 2FA TOTP et e-mail,
re-confirmation, verrouillage, mot de passe initial, vérification d'e-mail, réinitialisation,
rotation du refresh token avec détection de réutilisation), utilisateurs, rôles, permissions,
entreprises (tenants), paramètres système, feature flags, organisations/membres, demandes
de compte entreprise, agences, expéditeurs/destinataires (RGPD : anonymisation), colis (cycle de
vie, export CSV, QR code, corrections, affectation), tournées, scans, positions GPS et
simulateur, preuves de livraison (signature/photo), suivi public, espace destinataire, espace
client et réservation en ligne, devis et prix indicatifs, contact (et transfert e-mail),
planification (dispatch, optimisation, démo de conduite), géocodage, tableau de bord,
notifications (e-mail/SMS), journal d'audit + flux en direct, archives de logs, fichiers,
santé (live/ready/full), documentation `/docs`, 11 tâches planifiées, i18n FR/EN de l'API.

## 4. Correspondance des endpoints (179/179)

Vérifiée automatiquement : même ensemble « méthode + chemin » que le backend, rien ne manque,
rien en trop. « Accès » reprend les décorateurs NestJS (`P.*` = permissions logistiques).

| # | Méthode | Chemin | Ancien handler NestJS | Accès | Particularités | Fichier Next.js |
|---|---|---|---|---|---|---|
| 1 | GET | `/api/v1/admin/audit` | `AuditController.list` | { permissions: ['audit:read'] } |  | `api/v1/admin/audit/route.ts` |
| 2 | GET | `/api/v1/admin/audit/stream` | `AuditController.stream` | { permissions: ['audit:read'] } | limite aucune | `api/v1/admin/audit/stream/route.ts` |
| 3 | GET | `/api/v1/agencies` | `AgenciesController.list` | { permissions: [P.AGENCIES_READ] } |  | `api/v1/agencies/route.ts` |
| 4 | POST | `/api/v1/agencies` | `AgenciesController.create` | { permissions: [P.AGENCIES_MANAGE] } |  | `api/v1/agencies/route.ts` |
| 5 | GET | `/api/v1/agencies/:id` | `AgenciesController.findOne` | { permissions: [P.AGENCIES_READ] } |  | `api/v1/agencies/[id]/route.ts` |
| 6 | PATCH | `/api/v1/agencies/:id` | `AgenciesController.update` | { permissions: [P.AGENCIES_MANAGE] } |  | `api/v1/agencies/[id]/route.ts` |
| 7 | POST | `/api/v1/auth/change-initial-password` | `AuthController.changeInitialPassword` | { authenticated: true, allowedWhilePasswordChange: true } | limite 10/min | `api/v1/auth/change-initial-password/route.ts` |
| 8 | POST | `/api/v1/auth/change-password` | `AuthController.changePassword` | { authenticated: true } | limite 10/min | `api/v1/auth/change-password/route.ts` |
| 9 | POST | `/api/v1/auth/login` | `AuthController.login` | public | limite 10/min | `api/v1/auth/login/route.ts` |
| 10 | POST | `/api/v1/auth/login/mfa` | `AuthController.loginMfa` | public | limite 10/min | `api/v1/auth/login/mfa/route.ts` |
| 11 | POST | `/api/v1/auth/login/mfa/resend` | `AuthController.loginMfaResend` | public | limite 3/min | `api/v1/auth/login/mfa/resend/route.ts` |
| 12 | POST | `/api/v1/auth/login/request-otp` | `AuthController.requestLoginOtp` | public | limite 10/min | `api/v1/auth/login/request-otp/route.ts` |
| 13 | POST | `/api/v1/auth/login/verify-otp` | `AuthController.verifyLoginOtp` | public | limite 10/min | `api/v1/auth/login/verify-otp/route.ts` |
| 14 | POST | `/api/v1/auth/logout` | `AuthController.logout` | { authenticated: true, allowedWhilePasswordChange: true } | limite 10/min | `api/v1/auth/logout/route.ts` |
| 15 | GET | `/api/v1/auth/me` | `AuthController.me` | { authenticated: true } | limite 60/min | `api/v1/auth/me/route.ts` |
| 16 | GET | `/api/v1/auth/mfa` | `AuthController.mfaStatus` | { authenticated: true } | limite 10/min | `api/v1/auth/mfa/route.ts` |
| 17 | POST | `/api/v1/auth/mfa/disable` | `AuthController.mfaDisable` | { authenticated: true, stepUp: true } | limite 10/min | `api/v1/auth/mfa/disable/route.ts` |
| 18 | POST | `/api/v1/auth/mfa/email/enable` | `AuthController.mfaEnableEmail` | { authenticated: true, stepUp: true } | limite 10/min | `api/v1/auth/mfa/email/enable/route.ts` |
| 19 | POST | `/api/v1/auth/mfa/enroll` | `AuthController.mfaEnroll` | { authenticated: true, stepUp: true } | limite 10/min | `api/v1/auth/mfa/enroll/route.ts` |
| 20 | POST | `/api/v1/auth/mfa/switch-to-email` | `AuthController.mfaSwitchToEmail` | { authenticated: true, stepUp: true } | limite 10/min | `api/v1/auth/mfa/switch-to-email/route.ts` |
| 21 | POST | `/api/v1/auth/mfa/verify-enroll` | `AuthController.mfaVerifyEnroll` | { authenticated: true, stepUp: true } | limite 10/min | `api/v1/auth/mfa/verify-enroll/route.ts` |
| 22 | POST | `/api/v1/auth/refresh` | `AuthController.refresh` | public | limite 60/min | `api/v1/auth/refresh/route.ts` |
| 23 | POST | `/api/v1/auth/register` | `AuthController.register` | public | limite 10/min | `api/v1/auth/register/route.ts` |
| 24 | POST | `/api/v1/auth/request-password-reset` | `AuthController.requestPasswordReset` | public | limite 10/min | `api/v1/auth/request-password-reset/route.ts` |
| 25 | POST | `/api/v1/auth/resend-verification` | `AuthController.resendVerification` | public | limite 10/min | `api/v1/auth/resend-verification/route.ts` |
| 26 | POST | `/api/v1/auth/reset-password` | `AuthController.resetPassword` | public | limite 10/min | `api/v1/auth/reset-password/route.ts` |
| 27 | POST | `/api/v1/auth/step-up` | `AuthController.stepUp` | { authenticated: true } | limite 10/min | `api/v1/auth/step-up/route.ts` |
| 28 | POST | `/api/v1/auth/step-up/send-code` | `AuthController.stepUpSendCode` | { authenticated: true } | limite 3/min | `api/v1/auth/step-up/send-code/route.ts` |
| 29 | GET | `/api/v1/auth/verify-email` | `AuthController.verifyByLinkGet` | public | limite 10/min | `api/v1/auth/verify-email/route.ts` |
| 30 | POST | `/api/v1/auth/verify-email/code` | `AuthController.verifyByCode` | public | limite 10/min | `api/v1/auth/verify-email/code/route.ts` |
| 31 | POST | `/api/v1/auth/verify-email/link` | `AuthController.verifyByLinkPost` | public | limite 10/min | `api/v1/auth/verify-email/link/route.ts` |
| 32 | GET | `/api/v1/countries` | `CountriesController.list` | public |  | `api/v1/countries/route.ts` |
| 33 | GET | `/api/v1/couriers` | `CouriersController.list` | { permissions: [P.COURIERS_READ] } |  | `api/v1/couriers/route.ts` |
| 34 | POST | `/api/v1/couriers` | `CouriersController.create` | { permissions: [P.COURIERS_MANAGE] } |  | `api/v1/couriers/route.ts` |
| 35 | GET | `/api/v1/couriers/:id` | `CouriersController.findOne` | { permissions: [P.COURIERS_READ] } |  | `api/v1/couriers/[id]/route.ts` |
| 36 | PATCH | `/api/v1/couriers/:id` | `CouriersController.update` | { permissions: [P.COURIERS_MANAGE] } |  | `api/v1/couriers/[id]/route.ts` |
| 37 | GET | `/api/v1/couriers/me` | `CouriersController.me` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/route.ts` |
| 38 | GET | `/api/v1/couriers/me/history` | `CouriersController.history` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/history/route.ts` |
| 39 | POST | `/api/v1/couriers/me/location` | `LocationsController.report` | { permissions: [P.COURIER_SELF] } | limite 20/min | `api/v1/couriers/me/location/route.ts` |
| 40 | POST | `/api/v1/couriers/me/location/start` | `LocationsController.start` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/location/start/route.ts` |
| 41 | POST | `/api/v1/couriers/me/location/stop` | `LocationsController.stop` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/location/stop/route.ts` |
| 42 | GET | `/api/v1/couriers/me/missions` | `CouriersController.missions` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/missions/route.ts` |
| 43 | GET | `/api/v1/couriers/me/missions/:shipmentId` | `CouriersController.mission` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/missions/[shipmentId]/route.ts` |
| 44 | GET | `/api/v1/couriers/me/tours` | `CouriersController.tours` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/tours/route.ts` |
| 45 | GET | `/api/v1/couriers/me/tours/:id` | `ToursController.courierTour` | { permissions: [P.COURIER_SELF] } |  | `api/v1/couriers/me/tours/[id]/route.ts` |
| 46 | GET | `/api/v1/customers` | `CustomersController.listCustomers` | { permissions: [P.CUSTOMERS_READ] } |  | `api/v1/customers/route.ts` |
| 47 | POST | `/api/v1/customers` | `CustomersController.createCustomer` | { permissions: [P.CUSTOMERS_MANAGE] } |  | `api/v1/customers/route.ts` |
| 48 | GET | `/api/v1/customers/:id` | `CustomersController.findCustomer` | { permissions: [P.CUSTOMERS_READ] } |  | `api/v1/customers/[id]/route.ts` |
| 49 | PATCH | `/api/v1/customers/:id` | `CustomersController.updateCustomer` | { permissions: [P.CUSTOMERS_MANAGE] } |  | `api/v1/customers/[id]/route.ts` |
| 50 | GET | `/api/v1/dashboard/delivery-performance` | `DashboardController.performance` | { permissions: [P.DASHBOARD_READ] } |  | `api/v1/dashboard/delivery-performance/route.ts` |
| 51 | GET | `/api/v1/dashboard/shipments` | `DashboardController.volume` | { permissions: [P.DASHBOARD_READ] } |  | `api/v1/dashboard/shipments/route.ts` |
| 52 | GET | `/api/v1/dashboard/summary` | `DashboardController.summary` | { permissions: [P.DASHBOARD_READ] } |  | `api/v1/dashboard/summary/route.ts` |
| 53 | POST | `/api/v1/dispatch/assign` | `DispatchController.assign` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/dispatch/assign/route.ts` |
| 54 | GET | `/api/v1/dispatch/board` | `DispatchController.board` | { permissions: [P.TOURS_READ, P.SHIPMENTS_READ] } |  | `api/v1/dispatch/board/route.ts` |
| 55 | POST | `/api/v1/dispatch/parcels/:id/locate` | `DispatchController.locate` | { permissions: [P.TOURS_MANAGE] } | limite 30/min | `api/v1/dispatch/parcels/[id]/locate/route.ts` |
| 56 | DELETE | `/api/v1/dispatch/tours/:id/demo` | `DispatchController.stopDemo` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/dispatch/tours/[id]/demo/route.ts` |
| 57 | POST | `/api/v1/dispatch/tours/:id/demo` | `DispatchController.demo` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/dispatch/tours/[id]/demo/route.ts` |
| 58 | POST | `/api/v1/dispatch/tours/:id/optimize` | `DispatchController.optimize` | { permissions: [P.TOURS_MANAGE] } | limite 20/min | `api/v1/dispatch/tours/[id]/optimize/route.ts` |
| 59 | GET | `/api/v1/dispatch/tours/:id/route` | `DispatchController.route` | { permissions: [P.TOURS_READ] } | limite 60/min | `api/v1/dispatch/tours/[id]/route/route.ts` |
| 60 | POST | `/api/v1/dispatch/tours/:id/send` | `DispatchController.send` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/dispatch/tours/[id]/send/route.ts` |
| 61 | POST | `/api/v1/dispatch/unassign` | `DispatchController.unassign` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/dispatch/unassign/route.ts` |
| 62 | GET | `/api/v1/features` | `FeatureFlagsController.myFeatures` | { authenticated: true } |  | `api/v1/features/route.ts` |
| 63 | GET | `/api/v1/features/definitions` | `FeatureFlagsController.listFlags` | { permissions: ['features:read'] } |  | `api/v1/features/definitions/route.ts` |
| 64 | POST | `/api/v1/features/definitions` | `FeatureFlagsController.create` | { permissions: ['features:manage'], stepUp: true } |  | `api/v1/features/definitions/route.ts` |
| 65 | DELETE | `/api/v1/features/definitions/:key` | `FeatureFlagsController.remove` | { permissions: ['features:manage'], stepUp: true } |  | `api/v1/features/definitions/[key]/route.ts` |
| 66 | PATCH | `/api/v1/features/definitions/:key` | `FeatureFlagsController.update` | { permissions: ['features:manage'], stepUp: true } |  | `api/v1/features/definitions/[key]/route.ts` |
| 67 | GET | `/api/v1/features/definitions/:key/overrides` | `FeatureFlagsController.listOverrides` | { permissions: ['features:read'] } |  | `api/v1/features/definitions/[key]/overrides/route.ts` |
| 68 | PUT | `/api/v1/features/definitions/:key/overrides` | `FeatureFlagsController.setOverride` | { permissions: ['features:manage'], stepUp: true } |  | `api/v1/features/definitions/[key]/overrides/route.ts` |
| 69 | DELETE | `/api/v1/features/definitions/:key/overrides/:userId` | `FeatureFlagsController.removeOverride` | { permissions: ['features:manage'], stepUp: true } |  | `api/v1/features/definitions/[key]/overrides/[userId]/route.ts` |
| 70 | POST | `/api/v1/files` | `FilesController.upload` | { permissions: ['files:upload'] } | upload | `api/v1/files/route.ts` |
| 71 | DELETE | `/api/v1/files/:id` | `FilesController.remove` | { permissions: ['files:delete:own'], ownership: { resource: 'file', param: 'id' } } |  | `api/v1/files/[id]/route.ts` |
| 72 | GET | `/api/v1/files/:id/download` | `FilesController.download` | { permissions: ['files:read:own'], ownership: { resource: 'file', param: 'id' } } |  | `api/v1/files/[id]/download/route.ts` |
| 73 | GET | `/api/v1/files/me` | `FilesController.listOwn` | { permissions: ['files:read:own'] } |  | `api/v1/files/me/route.ts` |
| 74 | GET | `/api/v1/geo/reverse` | `DispatchController.reverse` | { permissions: [P.SHIPMENTS_CREATE] } | limite 60/min | `api/v1/geo/reverse/route.ts` |
| 75 | GET | `/api/v1/geo/search` | `DispatchController.search` | { permissions: [P.SHIPMENTS_CREATE] } | limite 60/min | `api/v1/geo/search/route.ts` |
| 76 | GET | `/api/v1/health` | `HealthController.check` | public | limite aucune | `api/v1/health/route.ts` |
| 77 | GET | `/api/v1/health/live` | `HealthController.live` | public | limite aucune | `api/v1/health/live/route.ts` |
| 78 | GET | `/api/v1/health/ready` | `HealthController.ready` | public | limite aucune | `api/v1/health/ready/route.ts` |
| 79 | GET | `/api/v1/locations/live` | `LocationsController.live` | { permissions: [P.LOCATIONS_READ] } |  | `api/v1/locations/live/route.ts` |
| 80 | GET | `/api/v1/locations/simulator` | `LocationsController.simulatorStatus` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/locations/simulator/route.ts` |
| 81 | GET | `/api/v1/locations/simulator/route` | `LocationsController.simulatorRoute` | { permissions: [P.TOURS_MANAGE] } | limite 30/min | `api/v1/locations/simulator/route/route.ts` |
| 82 | GET | `/api/v1/logs/archives` | `LogsController.listArchives` | { permissions: ['logs:read'] } |  | `api/v1/logs/archives/route.ts` |
| 83 | GET | `/api/v1/logs/archives/download` | `LogsController.download` | { permissions: ['logs:read'] } |  | `api/v1/logs/archives/download/route.ts` |
| 84 | POST | `/api/v1/me/bookings` | `CustomerSpaceController.book` | { permissions: [P.CUSTOMER_SELF] } | limite 20/min | `api/v1/me/bookings/route.ts` |
| 85 | GET | `/api/v1/me/shipments` | `CustomerSpaceController.list` | { permissions: [P.CUSTOMER_SELF] } |  | `api/v1/me/shipments/route.ts` |
| 86 | GET | `/api/v1/me/shipments/:id` | `CustomerSpaceController.findOne` | { permissions: [P.CUSTOMER_SELF] } |  | `api/v1/me/shipments/[id]/route.ts` |
| 87 | POST | `/api/v1/me/shipments/:id/cancel` | `CustomerSpaceController.cancel` | { permissions: [P.CUSTOMER_SELF] } |  | `api/v1/me/shipments/[id]/cancel/route.ts` |
| 88 | GET | `/api/v1/me/shipments/:id/qr.svg` | `CustomerSpaceController.qr` | { permissions: [P.CUSTOMER_SELF] } |  | `api/v1/me/shipments/[id]/qr.svg/route.ts` |
| 89 | GET | `/api/v1/notifications` | `NotificationsController.list` | { permissions: [P.ORG_MANAGE] } |  | `api/v1/notifications/route.ts` |
| 90 | GET | `/api/v1/organizations/current` | `CurrentOrganizationController.current` | { permissions: [P.ORG_READ] } |  | `api/v1/organizations/current/route.ts` |
| 91 | PATCH | `/api/v1/organizations/current` | `CurrentOrganizationController.update` | { permissions: [P.ORG_MANAGE] } |  | `api/v1/organizations/current/route.ts` |
| 92 | GET | `/api/v1/organizations/current/members` | `CurrentOrganizationController.listMembers` | { permissions: [P.MEMBERS_READ] } |  | `api/v1/organizations/current/members/route.ts` |
| 93 | POST | `/api/v1/organizations/current/members` | `CurrentOrganizationController.createMember` | { permissions: [P.MEMBERS_MANAGE] } |  | `api/v1/organizations/current/members/route.ts` |
| 94 | PATCH | `/api/v1/organizations/current/members/:userId` | `CurrentOrganizationController.updateMember` | { permissions: [P.MEMBERS_MANAGE] } |  | `api/v1/organizations/current/members/[userId]/route.ts` |
| 95 | POST | `/api/v1/organizations/current/members/:userId/reset-password` | `CurrentOrganizationController.resetPassword` | { permissions: [P.MEMBERS_MANAGE] } |  | `api/v1/organizations/current/members/[userId]/reset-password/route.ts` |
| 96 | GET | `/api/v1/permissions` | `PermissionsController.list` | { permissions: ['permissions:read'] } |  | `api/v1/permissions/route.ts` |
| 97 | POST | `/api/v1/permissions` | `PermissionsController.create` | { permissions: ['permissions:create'] } |  | `api/v1/permissions/route.ts` |
| 98 | DELETE | `/api/v1/permissions/:id` | `PermissionsController.remove` | { permissions: ['permissions:delete'] } |  | `api/v1/permissions/[id]/route.ts` |
| 99 | GET | `/api/v1/permissions/:id` | `PermissionsController.findOne` | { permissions: ['permissions:read'] } |  | `api/v1/permissions/[id]/route.ts` |
| 100 | GET | `/api/v1/platform/organizations` | `PlatformController.list` | { permissions: ['tenants:read'] } |  | `api/v1/platform/organizations/route.ts` |
| 101 | POST | `/api/v1/platform/organizations` | `PlatformController.create` | { permissions: ['tenants:manage'] } |  | `api/v1/platform/organizations/route.ts` |
| 102 | GET | `/api/v1/platform/organizations/:id` | `PlatformController.findOne` | { permissions: ['tenants:read'] } |  | `api/v1/platform/organizations/[id]/route.ts` |
| 103 | POST | `/api/v1/platform/organizations/:id/status` | `PlatformController.setStatus` | { permissions: ['tenants:manage'], stepUp: true } |  | `api/v1/platform/organizations/[id]/status/route.ts` |
| 104 | GET | `/api/v1/platform/requests` | `RequestsController.platformInbox` | { permissions: ['tenants:read'] } |  | `api/v1/platform/requests/route.ts` |
| 105 | PATCH | `/api/v1/platform/requests/:id` | `RequestsController.handlePlatform` | { permissions: ['tenants:manage'] } |  | `api/v1/platform/requests/[id]/route.ts` |
| 106 | POST | `/api/v1/platform/requests/:id/approve` | `PlatformController.approveBusinessRequest` | { permissions: ['tenants:manage'] } |  | `api/v1/platform/requests/[id]/approve/route.ts` |
| 107 | GET | `/api/v1/platform/stats` | `PlatformController.stats` | { permissions: ['tenants:read'] } |  | `api/v1/platform/stats/route.ts` |
| 108 | GET | `/api/v1/public/carriers` | `PublicServicesController.carriers` | public |  | `api/v1/public/carriers/route.ts` |
| 109 | POST | `/api/v1/public/contact` | `PublicServicesController.contact` | public | limite 5/min | `api/v1/public/contact/route.ts` |
| 110 | GET | `/api/v1/public/points` | `PublicServicesController.points` | public |  | `api/v1/public/points/route.ts` |
| 111 | GET | `/api/v1/public/quote` | `PublicServicesController.quote` | public | limite 60/min | `api/v1/public/quote/route.ts` |
| 112 | GET | `/api/v1/recipients` | `CustomersController.listRecipients` | { permissions: [P.CUSTOMERS_READ] } |  | `api/v1/recipients/route.ts` |
| 113 | POST | `/api/v1/recipients` | `CustomersController.createRecipient` | { permissions: [P.CUSTOMERS_MANAGE] } |  | `api/v1/recipients/route.ts` |
| 114 | PATCH | `/api/v1/recipients/:id` | `CustomersController.updateRecipient` | { permissions: [P.CUSTOMERS_MANAGE] } |  | `api/v1/recipients/[id]/route.ts` |
| 115 | POST | `/api/v1/recipients/:id/anonymize` | `CustomersController.anonymize` | { permissions: [P.ORG_MANAGE] } |  | `api/v1/recipients/[id]/anonymize/route.ts` |
| 116 | GET | `/api/v1/requests` | `RequestsController.inbox` | { permissions: [P.REQUESTS_MANAGE] } |  | `api/v1/requests/route.ts` |
| 117 | PATCH | `/api/v1/requests/delivery/:id` | `RequestsController.handleDelivery` | { permissions: [P.REQUESTS_MANAGE] } |  | `api/v1/requests/delivery/[id]/route.ts` |
| 118 | PATCH | `/api/v1/requests/messages/:id` | `RequestsController.handleMessage` | { permissions: [P.REQUESTS_MANAGE] } |  | `api/v1/requests/messages/[id]/route.ts` |
| 119 | GET | `/api/v1/roles` | `RolesController.list` | { permissions: ['roles:read'] } |  | `api/v1/roles/route.ts` |
| 120 | POST | `/api/v1/roles` | `RolesController.create` | { permissions: ['roles:create'] } |  | `api/v1/roles/route.ts` |
| 121 | DELETE | `/api/v1/roles/:id` | `RolesController.remove` | { permissions: ['roles:delete'] } |  | `api/v1/roles/[id]/route.ts` |
| 122 | GET | `/api/v1/roles/:id` | `RolesController.findOne` | { permissions: ['roles:read'] } |  | `api/v1/roles/[id]/route.ts` |
| 123 | PATCH | `/api/v1/roles/:id` | `RolesController.update` | { permissions: ['roles:update'] } |  | `api/v1/roles/[id]/route.ts` |
| 124 | PUT | `/api/v1/roles/:id/permissions` | `RolesController.setPermissions` | { permissions: ['permissions:assign'] } |  | `api/v1/roles/[id]/permissions/route.ts` |
| 125 | POST | `/api/v1/scans` | `ScansController.scan` | { permissions: [P.SCANS_CREATE] } | limite 120/min | `api/v1/scans/route.ts` |
| 126 | GET | `/api/v1/shipments` | `ShipmentsController.list` | { permissions: [P.SHIPMENTS_READ] } |  | `api/v1/shipments/route.ts` |
| 127 | POST | `/api/v1/shipments` | `ShipmentsController.create` | { permissions: [P.SHIPMENTS_CREATE] } |  | `api/v1/shipments/route.ts` |
| 128 | GET | `/api/v1/shipments/:id` | `ShipmentsController.findOne` | { permissions: [P.SHIPMENTS_READ] } |  | `api/v1/shipments/[id]/route.ts` |
| 129 | PATCH | `/api/v1/shipments/:id` | `ShipmentsController.update` | { permissions: [P.SHIPMENTS_UPDATE] } |  | `api/v1/shipments/[id]/route.ts` |
| 130 | POST | `/api/v1/shipments/:id/assign` | `ShipmentsController.assign` | { permissions: [P.SHIPMENTS_ASSIGN] } |  | `api/v1/shipments/[id]/assign/route.ts` |
| 131 | POST | `/api/v1/shipments/:id/cancel` | `ShipmentsController.cancel` | { permissions: [P.SHIPMENTS_CANCEL] } |  | `api/v1/shipments/[id]/cancel/route.ts` |
| 132 | POST | `/api/v1/shipments/:id/corrections` | `ShipmentsController.correct` | { permissions: [P.SHIPMENTS_CORRECT] } |  | `api/v1/shipments/[id]/corrections/route.ts` |
| 133 | GET | `/api/v1/shipments/:id/events` | `ShipmentsController.events` | { permissions: [P.SHIPMENTS_READ] } |  | `api/v1/shipments/[id]/events/route.ts` |
| 134 | GET | `/api/v1/shipments/:id/proof-of-delivery` | `ProofsController.list` | { permissions: [P.PROOFS_READ] } |  | `api/v1/shipments/[id]/proof-of-delivery/route.ts` |
| 135 | POST | `/api/v1/shipments/:id/proof-of-delivery` | `ProofsController.create` | { permissions: [P.COURIER_SELF] } | upload | `api/v1/shipments/[id]/proof-of-delivery/route.ts` |
| 136 | GET | `/api/v1/shipments/:id/qr.svg` | `ShipmentsController.qr` | { permissions: [P.SHIPMENTS_READ] } |  | `api/v1/shipments/[id]/qr.svg/route.ts` |
| 137 | POST | `/api/v1/shipments/:id/transitions` | `ShipmentsController.transition` | { permissions: [P.SHIPMENTS_TRANSITION] } |  | `api/v1/shipments/[id]/transitions/route.ts` |
| 138 | POST | `/api/v1/shipments/:id/unassign` | `ShipmentsController.unassign` | { permissions: [P.SHIPMENTS_ASSIGN] } |  | `api/v1/shipments/[id]/unassign/route.ts` |
| 139 | GET | `/api/v1/shipments/by-tracking/:trackingNumber` | `ShipmentsController.byTracking` | { permissions: [P.SHIPMENTS_READ] } |  | `api/v1/shipments/by-tracking/[trackingNumber]/route.ts` |
| 140 | GET | `/api/v1/shipments/export.csv` | `ShipmentsController.export` | { permissions: [P.SHIPMENTS_EXPORT] } |  | `api/v1/shipments/export.csv/route.ts` |
| 141 | GET | `/api/v1/storage/local/:token` | `LocalFilesController.download` | public |  | `api/v1/storage/local/[token]/route.ts` |
| 142 | GET | `/api/v1/system-settings` | `SystemSettingsController.list` | { permissions: ['system:settings:read'] } |  | `api/v1/system-settings/route.ts` |
| 143 | PUT | `/api/v1/system-settings` | `SystemSettingsController.upsert` | { permissions: ['system:settings:manage'] } |  | `api/v1/system-settings/route.ts` |
| 144 | DELETE | `/api/v1/system-settings/:key` | `SystemSettingsController.remove` | { permissions: ['system:settings:manage'] } |  | `api/v1/system-settings/[key]/route.ts` |
| 145 | GET | `/api/v1/system-settings/:key` | `SystemSettingsController.findOne` | { permissions: ['system:settings:read'] } |  | `api/v1/system-settings/[key]/route.ts` |
| 146 | GET | `/api/v1/tenants` | `TenantsController.list` | { permissions: ['tenants:read'] } |  | `api/v1/tenants/route.ts` |
| 147 | POST | `/api/v1/tenants` | `TenantsController.create` | { permissions: ['tenants:manage'], stepUp: true } |  | `api/v1/tenants/route.ts` |
| 148 | DELETE | `/api/v1/tenants/:id` | `TenantsController.remove` | { permissions: ['tenants:manage'], stepUp: true } |  | `api/v1/tenants/[id]/route.ts` |
| 149 | GET | `/api/v1/tenants/:id` | `TenantsController.findOne` | { permissions: ['tenants:read'] } |  | `api/v1/tenants/[id]/route.ts` |
| 150 | PATCH | `/api/v1/tenants/:id` | `TenantsController.update` | { permissions: ['tenants:manage'], stepUp: true } |  | `api/v1/tenants/[id]/route.ts` |
| 151 | GET | `/api/v1/tours` | `ToursController.list` | { permissions: [P.TOURS_READ] } |  | `api/v1/tours/route.ts` |
| 152 | POST | `/api/v1/tours` | `ToursController.create` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/tours/route.ts` |
| 153 | GET | `/api/v1/tours/:id` | `ToursController.findOne` | { permissions: [P.TOURS_READ] } |  | `api/v1/tours/[id]/route.ts` |
| 154 | POST | `/api/v1/tours/:id/assignments` | `ToursController.addStops` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/tours/[id]/assignments/route.ts` |
| 155 | DELETE | `/api/v1/tours/:id/assignments/:shipmentId` | `ToursController.removeStop` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/tours/[id]/assignments/[shipmentId]/route.ts` |
| 156 | POST | `/api/v1/tours/:id/cancel` | `ToursController.cancel` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/tours/[id]/cancel/route.ts` |
| 157 | POST | `/api/v1/tours/:id/complete` | `ToursController.complete` | { permissions: [P.COURIER_SELF] } |  | `api/v1/tours/[id]/complete/route.ts` |
| 158 | POST | `/api/v1/tours/:id/ready` | `ToursController.ready` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/tours/[id]/ready/route.ts` |
| 159 | POST | `/api/v1/tours/:id/reorder` | `ToursController.reorder` | { permissions: [P.TOURS_MANAGE] } |  | `api/v1/tours/[id]/reorder/route.ts` |
| 160 | POST | `/api/v1/tours/:id/resume` | `ToursController.resume` | { permissions: [P.COURIER_SELF] } |  | `api/v1/tours/[id]/resume/route.ts` |
| 161 | POST | `/api/v1/tours/:id/simulator/position` | `LocationsController.simulate` | { permissions: [P.TOURS_MANAGE] } | limite 90/min | `api/v1/tours/[id]/simulator/position/route.ts` |
| 162 | POST | `/api/v1/tours/:id/start` | `ToursController.start` | { permissions: [P.COURIER_SELF] } |  | `api/v1/tours/[id]/start/route.ts` |
| 163 | POST | `/api/v1/tours/:id/stop` | `ToursController.pause` | { permissions: [P.COURIER_SELF] } |  | `api/v1/tours/[id]/stop/route.ts` |
| 164 | GET | `/api/v1/tours/:id/trace` | `LocationsController.trace` | { permissions: [P.LOCATIONS_HISTORY] } |  | `api/v1/tours/[id]/trace/route.ts` |
| 165 | GET | `/api/v1/tracking/:trackingNumber` | `TrackingController.lookup` | public | limite 30/min | `api/v1/tracking/[trackingNumber]/route.ts` |
| 166 | GET | `/api/v1/tracking/:trackingNumber/recipient/live` | `RecipientSpaceController.live` | public | limite 30/min | `api/v1/tracking/[trackingNumber]/recipient/live/route.ts` |
| 167 | GET | `/api/v1/tracking/:trackingNumber/recipient/options` | `RecipientSpaceController.options` | public |  | `api/v1/tracking/[trackingNumber]/recipient/options/route.ts` |
| 168 | POST | `/api/v1/tracking/:trackingNumber/recipient/requests` | `RecipientSpaceController.request` | public | limite 10/min | `api/v1/tracking/[trackingNumber]/recipient/requests/route.ts` |
| 169 | POST | `/api/v1/tracking/:trackingNumber/recipient/verify` | `RecipientSpaceController.verify` | public | limite 5/min | `api/v1/tracking/[trackingNumber]/recipient/verify/route.ts` |
| 170 | GET | `/api/v1/users` | `UsersController.list` | { permissions: ['users:read'] } |  | `api/v1/users/route.ts` |
| 171 | POST | `/api/v1/users` | `UsersController.create` | { permissions: ['users:create'] } |  | `api/v1/users/route.ts` |
| 172 | DELETE | `/api/v1/users/:id` | `UsersController.remove` | { permissions: ['users:delete'] } |  | `api/v1/users/[id]/route.ts` |
| 173 | GET | `/api/v1/users/:id` | `UsersController.findOne` | { permissions: ['users:read'] } |  | `api/v1/users/[id]/route.ts` |
| 174 | PATCH | `/api/v1/users/:id` | `UsersController.update` | { permissions: ['users:update'] } |  | `api/v1/users/[id]/route.ts` |
| 175 | POST | `/api/v1/users/:id/disable` | `UsersController.disable` | { permissions: ['users:disable'] } |  | `api/v1/users/[id]/disable/route.ts` |
| 176 | POST | `/api/v1/users/:id/enable` | `UsersController.enable` | { permissions: ['users:disable'] } |  | `api/v1/users/[id]/enable/route.ts` |
| 177 | PUT | `/api/v1/users/:id/roles` | `UsersController.setRoles` | { permissions: ['roles:assign'] } |  | `api/v1/users/[id]/roles/route.ts` |
| 178 | GET | `/api/v1/users/me` | `UsersController.getOwn` | { authenticated: true } |  | `api/v1/users/me/route.ts` |
| 179 | PATCH | `/api/v1/users/me` | `UsersController.updateOwn` | { permissions: ['profile:update:own'] } |  | `api/v1/users/me/route.ts` |


## 5. Authentification

Inchangée dans son fonctionnement : JWT HS256 (même secret, même durée, header `Bearer`),
refresh token en cookie `httpOnly; SameSite=Strict; Path=/` (`Secure` en staging/production),
même sérialisation que Express (librairie `cookie` 0.7), rotation et révocation en base,
détection de réutilisation, step-up par cookie `stepup`. Le frontend appelle désormais l'API
sur la **même origine** (`NEXT_PUBLIC_API_URL=/api/v1`) : le cookie `SameSite=Strict`
fonctionne sans configuration de domaine.

## 6. Sécurité

Conservé à l'identique : validation stricte (champs inconnus refusés), permissions avec
refus par défaut, isolation par entreprise, propriété des fichiers, IP autorisées des
super-admins, en-têtes Helmet sur l'API et CSP sur les pages, CORS (`CORS_ORIGIN`),
censure des secrets dans les logs, jamais de message interne sur une 500, secrets uniquement
côté serveur (aucune variable `NEXT_PUBLIC` sensible), contrôle du type réel des images.

Renforcé pour le serverless (sinon contournable d'une instance à l'autre) :
- limitation de requêtes **partagée** (Redis, même algorithme que `@nestjs/throttler`, script
  Lua testé sur un vrai Redis) ;
- anti-rejeu des codes TOTP **atomique et partagé** (avant : mémoire d'une instance) ;
- compteur anti-brute-force du code destinataire **partagé** ;
- tâches planifiées protégées par `CRON_SECRET` (comparaison à temps constant), 404 sinon ;
- verrou par tâche (pas d'exécution concurrente) ;
- configuration refusée si `STORAGE_PROVIDER=local` sur Vercel.

## 7. Base de données

**Aucune modification de schéma, aucune migration nouvelle, aucune donnée perdue.** Même
schéma, mêmes 20 migrations (déplacées dans `frontend/prisma`), même base. Les fichiers déjà
envoyés en développement ont été copiés (51/51) dans `frontend/var/storage`.

## 8. Dépendances

- **Supprimées de l'exécution** : `@nestjs/*`, `passport*`, `nestjs-i18n`, `nest-winston`,
  `winston-daily-rotate-file`, `helmet`, `compression`, `cookie-parser`, `body-parser`, `multer`,
  `@nestjs/terminus`, `rxjs` (encore importé par un service, sans rôle à l'exécution).
- **Conservées, mêmes versions** : Prisma 7.10.1 (+ adapter-pg, pg), class-validator 0.15.1,
  class-transformer 0.5.1, jsonwebtoken 9.0.3, bcryptjs, otplib, nodemailer, handlebars,
  twilio, AWS SDK S3, winston, qrcode, @sentry/node + profiling, cron 4.4.0, cookie 0.7.2.
- **Ajoutées** : `@upstash/redis` (état partagé), `class-validator-jsonschema`, `string-format`
  (formateur de nestjs-i18n), `tsx` (seeds), `jest`/`ts-jest`/`supertest` (tests).
- `npm audit --omit=dev` : **0 vulnérabilité**.

## 9. Tests exécutés

| Suite | Avant (NestJS) | Après (Next.js) |
|---|---|---|
| Tests unitaires | 587 / 587 | **488 / 488** (+16 nouveaux) — les 99 tests restants visaient les guards, intercepteurs, filtres et pipes NestJS, remplacés par les tests de parité et l'e2e |
| Tests de bout en bout de l'API (mêmes fichiers) | 113 / 113 | **113 / 113** |
| Parité avec les bibliothèques NestJS | — | throttler (algorithme et IP), choix de langue, Lua Redis vs mémoire : identiques |
| Comparaisons en direct NestJS ↔ Next | — | `/countries` (octets identiques, FR/EN), santé, CORS, 404, erreurs d'authentification |
| Documentation | — | 178 opérations documentées = routes servies (test) ; Swagger UI rendu sans erreur |
| Build de production | — | OK |
| Parcours réel sur le build de production | — | **14 / 14** (connexion, rotation et réutilisation du refresh, colis, CSV, suivi public, refus 401/403, déconnexion) |
| Navigateur réel sur le build de production | — | connexion par le formulaire, tableau de bord, liste des colis, session restaurée après rechargement, aucune erreur 5xx |
| Vérification de types, lint | — | OK |

## 10. Écarts de comportement (volontaires)

- Corps > 1 Mo : **413** au lieu de 500 (bug NestJS corrigé).
- Notifications : envoyées **immédiatement** après le changement de statut (avant : sous 30 s) ;
  nouvelles tentatives chaque minute (Vercel Cron) au lieu de 30 s.
- Démo de conduite : même modèle de mouvement, exécutée par cycles de 55 s relancés chaque minute.
- Flux d'audit en direct : lit la base toutes les 2 s (délai ≤ 2 s), se reconnecte toutes les ~280 s.
- Logs : sur Vercel, JSON sur la sortie standard (logs Vercel) au lieu de fichiers ; la table
  `logs` et l'archivage S3 sont conservés.
- Erreur de JSON invalide : contient désormais `requestId`.
- Seuil mémoire de santé : à régler par environnement (`HEALTH_MEMORY_RSS_MB`).

## 11. Points ouverts

1. **Le dossier `backend/` n'a pas été supprimé** : la suppression a été refusée par le
   système de permissions de l'assistant. Il n'est plus utilisé (ni au lancement, ni en test ;
   ses docs, données et scripts utiles ont été déplacés). À supprimer : `rm -rf backend`.
2. Non testé faute d'accès : déploiement réel sur Vercel, Upstash (API REST), S3, Twilio, Sentry,
   SMTP depuis Vercel. À valider au premier déploiement (prévoir `npm run test:e2e` en CI).
3. `POST /files` acceptait 10 Mo ; Vercel limite une requête à 4,5 Mo. Le frontend n'utilise pas
   cette route ; un envoi direct vers S3 serait nécessaire si de gros fichiers sont requis.
4. Pas de suite de tests d'interface (il n'y en avait pas) : seuls connexion et liste des colis
   ont été vérifiés dans un vrai navigateur.
5. Données de développement : le compte de démo `owner@demo-express.test` n'a pas d'e-mail
   vérifié (état antérieur à la migration).

## 12. Lancer l'application

Voir le [README](../README.md) : `cd frontend && npm install && npm run db:migrate:deploy &&
npm run dev` → http://localhost:3010 (pages, API `/api/v1`, documentation `/docs`).

## 13. Mise en production

Voir le [README](../README.md#mise-en-production-vercel) : projet Vercel (racine `frontend`,
offre Pro), PostgreSQL poolé, Redis Upstash, bucket S3 privé, variables de `.env.example`
(dont `CRON_SECRET`), crons de `vercel.json`.
