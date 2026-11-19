# HexaTrace

> La livraison, en toute traçabilité.

Plateforme multi-entreprises de gestion de livraisons : colis, tournées,
livreurs, scan, géolocalisation pendant les tournées, preuves de livraison et
suivi public.

**Une seule application Next.js full-stack**, déployée sur Vercel : les pages
et l'API (`/api/v1`) sont servies par le même projet, `frontend/`.

| Dossier | Rôle |
|---|---|
| `frontend/` | Application complète : pages (site public, espace entreprise, console plateforme, application livreur) et API |
| `frontend/src/app/api/v1` | Route handlers de l'API (179 endpoints) |
| `frontend/src/server` | Code serveur : services métier, authentification, autorisations, validation, tâches planifiées, intégrations |
| `frontend/prisma` | Schéma, migrations et seeds PostgreSQL |
| `docs/HEXATRACE.md` | Architecture, règles métier, sécurité, conformité |
| `docs/MIGRATION.md` | Migration NestJS → Next.js : rapport, correspondance des endpoints, résultats des tests |
| `docs/api/` | Documentation technique de l'API (sécurité, journaux, i18n, tests, revues de code) |

## Démarrage en développement

Prérequis : Node 20 ou plus récent (22 recommandé), PostgreSQL (Docker en local).

```bash
# 1. Base de données de développement (conteneur dédié, port 5460)
docker run -d --name hexatrace-postgres \
  -e POSTGRES_USER=hexatrace -e POSTGRES_PASSWORD=hexatrace_dev -e POSTGRES_DB=hexatrace \
  -p 127.0.0.1:5460:5432 -v hexatrace_pg_data:/var/lib/postgresql/data postgres:16-alpine
docker exec hexatrace-postgres psql -U hexatrace -c "CREATE DATABASE hexatrace_test;"

# 2. Application (pages + API), port 3010
cd frontend
cp .env.example .env.local   # puis renseigner DATABASE_URL, DATABASE_URL_TEST, JWT_*, MFA_ENCRYPTION_KEY…
npm install                  # génère aussi le client Prisma
npm run db:migrate:deploy
npm run db:seed              # rôles, permissions, comptes administrateurs initiaux
npm run db:seed:demo         # facultatif : entreprise de démonstration (refusé en production)
npm run dev
```

- Application : http://localhost:3010 — API : http://localhost:3010/api/v1 — documentation : http://localhost:3010/docs
- En local, les tâches planifiées (notifications, purges, archivage…) tournent dans le processus (`SCHEDULER_ENABLED=false` pour les couper).
- Sans Redis configuré, les compteurs (limitation de requêtes, verrous) sont en mémoire : c'est suffisant pour une seule instance.

### Comptes

- **Super-administrateur plateforme** : `sysadmin.kaeyros2024@yopmail.com`, mot de passe initial lu dans `INITIAL_SYSTEM_ADMIN_PASSWORD` ou, à défaut, généré et affiché une seule fois par `db:seed` ; à changer à la première connexion.
- **Démonstration** (`db:seed:demo`) : `owner@`, `dispatch@`, `support@`, `courier1@`, `courier2@demo-express.test`, mot de passe lu dans `DEMO_PASSWORD` ou, à défaut, généré et affiché à la fin du seed.

Sur téléphone, la caméra et la géolocalisation exigent **HTTPS** (sauf sur `localhost`).

## Vérifications

```bash
cd frontend
npm run type-check && npm run lint
npm test                              # tests unitaires du code serveur (488)
npm run test:setup && npm run test:e2e   # tests de bout en bout de l'API (113), base hexatrace_test
npm run build
# Parcours réel sur un serveur lancé (npm start ou dev) :
npx tsx test/smoke/setup.ts           # prépare la base de TEST
node test/smoke/api-flow.mjs http://localhost:3010 <agencyId> <motDePasse>
```

## Mise en production (Vercel)

1. **Projet Vercel** : *Root Directory* = `frontend`, framework Next.js. Offre **Pro** (usage commercial, crons à la minute).
2. **PostgreSQL hébergé avec pooling** (Neon ou Supabase via le Marketplace Vercel) : `DATABASE_URL` = URL *poolée*. Appliquer les migrations depuis un poste ou la CI : `DATABASE_URL=<url directe> npm run db:migrate:deploy`, puis `npm run db:seed` une fois.
3. **Redis Upstash** (Marketplace Vercel) : fournit `KV_REST_API_URL` et `KV_REST_API_TOKEN` — limitation de requêtes, anti-rejeu des codes TOTP, compteurs anti-brute-force et verrous partagés entre instances. **Indispensable en production.**
4. **Stockage S3 privé** : `STORAGE_PROVIDER=s3` et `S3_*` (le stockage local est refusé sur Vercel).
5. **Variables d'environnement** : toutes celles de `frontend/.env.example`, en particulier `APP_ENV=production`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `MFA_ENCRYPTION_KEY` (32 caractères min.), `CRON_SECRET` (32 caractères min.), `FRONTEND_URL`, `CORS_ORIGIN`, SMTP/SendGrid, Twilio, `NOTIFICATIONS_ENABLED=true`, `HEALTH_MEMORY_RSS_MB` sous la mémoire des fonctions (ex. 1536 pour 2 Go). Une configuration invalide bloque l'API avec un message listant les problèmes.
6. **Tâches planifiées** : déclarées dans `frontend/vercel.json` (11 crons), appelées par Vercel Cron sur `/api/cron/<tâche>` avec `Authorization: Bearer $CRON_SECRET`.
7. Limites Vercel à connaître : corps de requête ≤ 4,5 Mo (les photos de preuve sont compressées sur le téléphone), durée de fonction ≤ 300 s (le flux d'audit en direct se reconnecte automatiquement).
8. `NEXT_PUBLIC_MAP_TILE_URL` vers un fournisseur de tuiles sous contrat. Sauvegardes : celles du fournisseur PostgreSQL et du bucket (`frontend/scripts/db-backup.sh` pour une sauvegarde manuelle).
