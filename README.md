# HexaTrace

> La livraison, en toute traçabilité.

Plateforme multi-entreprises de gestion de livraisons : colis, tournées,
livreurs, scan, géolocalisation pendant les tournées, preuves de livraison et
suivi public.

| Dossier | Rôle |
|---|---|
| `backend/nestjs-starter` | API NestJS + Prisma + PostgreSQL |
| `frontend/nextjs-starter-template` | Application web Next.js (site public, espace entreprise, console plateforme, application livreur mobile) |
| `docs/HEXATRACE.md` | Architecture, règles métier, sécurité, points de conformité à valider |
| `docs/BRAND.md` | Nom, vérifications de marque et identité visuelle |

## Démarrage en développement

Prérequis : Node 20 ou plus récent (22 recommandé, version exigée par le starter), Docker.

```bash
# 1. Base de données de développement (conteneur dédié, port 5460)
docker run -d --name hexatrace-postgres \
  -e POSTGRES_USER=hexatrace -e POSTGRES_PASSWORD=hexatrace_dev -e POSTGRES_DB=hexatrace \
  -p 127.0.0.1:5460:5432 -v hexatrace_pg_data:/var/lib/postgresql/data postgres:16-alpine
docker exec hexatrace-postgres psql -U hexatrace -c "CREATE DATABASE hexatrace_test;"

# 2. API (port 3001)
cd backend/nestjs-starter
cp .env.example .env      # puis renseigner DATABASE_URL, JWT_*, PORT=3001,
                          # CORS_ORIGIN=http://localhost:3010, STORAGE_PROVIDER=local
npm install
npx prisma migrate deploy
npm run db:seed           # rôles, permissions, comptes administrateurs initiaux
npm run db:seed:demo      # facultatif : entreprise de démonstration (refusé en production)
npm run start:dev

# 3. Application web (port 3010)
cd ../../frontend/nextjs-starter-template
cp .env.example .env.local
npm install
npm run dev
```

### Comptes

- **Super-administrateur plateforme** : `sysadmin.kaeyros2024@yopmail.com`, mot de passe initial lu dans `INITIAL_SYSTEM_ADMIN_PASSWORD` ou, à défaut, généré aléatoirement et affiché une seule fois par `db:seed` ; à changer à la première connexion.
- **Démonstration** (`db:seed:demo`) : `owner@`, `dispatch@`, `support@`, `courier1@`, `courier2@demo-express.test`, mot de passe lu dans `DEMO_PASSWORD` (`.env`) ou, à défaut, généré et affiché à la fin du seed.

Sur téléphone, la caméra et la géolocalisation exigent **HTTPS** (sauf sur
`localhost`). Pour tester depuis un vrai téléphone, utilisez un tunnel HTTPS ou
un certificat local.

## Vérifications

```bash
# Backend
npm run typecheck && npm run lint && npm test
npm run test:setup && npm run test:e2e     # base hexatrace_test

# Frontend
npm run type-check && npm run lint && npm run build
```

## Production : à configurer

- `STORAGE_PROVIDER=s3` avec un bucket **privé** (`S3_*`). Le stockage local est réservé au développement.
- `NOTIFICATIONS_ENABLED=true`, avec SMTP ou SendGrid et, pour les SMS, Twilio.
- Mêmes domaines parents pour l’API et l’application (par exemple `app.` et `api.` d’un même domaine) : le cookie de session est `SameSite=Strict`.
- `TRUST_PROXY_HOPS` derrière un répartiteur de charge, et `THROTTLE_LIMIT` dimensionné pour les équipes qui partagent une même IP.
- `NEXT_PUBLIC_MAP_TILE_URL` pointant vers un fournisseur de tuiles sous contrat : les serveurs publics d’OpenStreetMap sont limités à un usage léger.
- Sauvegardes PostgreSQL et du bucket. Purge des positions : automatique chaque nuit.
