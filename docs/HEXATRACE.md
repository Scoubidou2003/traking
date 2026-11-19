# HexaTrace — architecture, décisions et points ouverts

Plateforme SaaS multi-entreprises de gestion de livraisons : expéditions,
tournées, livreurs, scan, géolocalisation pendant les tournées, preuves de
livraison et suivi public.

- `backend/nestjs-starter` : API NestJS 11 + Prisma 7 + PostgreSQL (starter existant, étendu).
- `frontend/nextjs-starter-template` : Next.js 16 (App Router) + React 19 + Tailwind 4 (starter existant, étendu).

## 1. Ce qui existait et ce qui a été conservé

Le backend fournissait déjà : authentification JWT (access token + refresh token
rotatif en cookie `HttpOnly`, `SameSite=Strict`), verrouillage après échecs,
MFA, RBAC à rangs avec garde « refus par défaut », tenants, journal d’audit
automatique, stockage S3, e-mails, SMS, i18n, santé, Swagger. Tout est conservé.
Le domaine logistique est construit **sur** ces briques, sans architecture
parallèle.

| Besoin | Choix | Raison |
|---|---|---|
| Entreprise (organisation) | Le modèle `Tenant` existant, enrichi (pays, fuseau, langue, devise, paramètres JSON, suspension) | Il était déjà relié aux utilisateurs et à l’audit |
| Appartenance | Un utilisateur appartient à **une** entreprise (`User.tenantId`) avec un rôle d’organisation | Modèle existant. Le multi-appartenance (une personne dans plusieurs entreprises) n’est **pas** implémenté (voir §10) |
| Super-administrateur plateforme | Rôle existant `SYSTEM_ADMIN` (type `SYSTEM`, sans tenant) | Déjà isolé des données des tenants |
| Rôles d’organisation | `ORGANIZATION_OWNER` (80), `ORGANIZATION_ADMIN` (70), `DISPATCHER` (50), `CUSTOMER_SUPPORT` (40), `COURIER` (20), `READ_ONLY` (15) | Catalogue unique : `src/common/authz/logistics-rbac.ts`, utilisé par le seed et les tests |

## 2. Isolation entre entreprises

- Toute requête métier passe par `requireTenantId(user)`
  (`src/common/authz/tenant-context.ts`). L’identifiant d’entreprise vient
  **toujours** du jeton, jamais d’un paramètre envoyé par le client.
- Chaque table logistique porte `tenantId`, indexé en premier.
- Une ressource d’une autre entreprise répond **404** (et non 403) : son existence ne fuit pas.
- Le super-administrateur plateforme n’a pas de tenant : il est refusé (403) sur
  les routes logistiques et ne voit que des agrégats dans la console.
- Suspendre une entreprise révoque les sessions de ses membres, bloque toute
  nouvelle connexion et invalide immédiatement les jetons en cours.
- Testé de bout en bout (`test/logistics.e2e-spec.ts`, bloc « tenant isolation »).

**Row-Level Security PostgreSQL : étudiée, non activée.** Avec le pool de
connexions de `@prisma/adapter-pg`, il faudrait poser `SET LOCAL app.tenant_id`
dans une transaction à chaque requête. Cela impose de faire passer toutes les
lectures par des transactions interactives (coût en performance, risque de fuite
si une requête y échappe). C’est une défense en profondeur à envisager en
phase 2, avec un rôle PostgreSQL dédié à l’application.

> Point préexistant à surveiller : le module `users` du starter (`/users`) ne
> filtre pas par tenant. Aucun rôle d’organisation ne possède les permissions
> `users:*`, donc les entreprises n’y ont pas accès. Les membres sont gérés via
> `/organizations/current/members`, qui est cloisonné. Ne pas attribuer
> `users:*` à un rôle d’organisation sans corriger ce module.

## 3. Cycle de vie des colis

Le seul endroit qui définit les transitions est
`src/modules/shipments/shipment-state-machine.ts`. Le seul code qui écrit
`shipments.status` est `ShipmentLifecycleService`.

```
CREATED → PICKUP_PENDING → PICKED_UP → AT_ORIGIN_HUB → IN_TRANSIT → AT_DESTINATION_HUB
      → ASSIGNED_TO_COURIER → OUT_FOR_DELIVERY → DELIVERED
                                     ↘ DELIVERY_ATTEMPTED / DELIVERY_FAILED → (retour en agence, ré-affectation, RETURN_IN_PROGRESS → RETURNED_TO_SENDER)
ON_HOLD et CANCELLED depuis les états non terminaux. DELIVERED, RETURNED_TO_SENDER, CANCELLED sont terminaux.
```

- **Qui peut faire quoi** : `OPS` (permission `shipments:transition`), `COURIER`
  (livreur affecté), `SYSTEM` (effets de bord : affectation, démarrage de tournée, preuve).
- **`DELIVERED` n’est atteignable que par une preuve de livraison** conforme à la politique de l’entreprise.
- **Motif obligatoire** pour annulation, mise en attente, tentative, échec et retour.
- **Concurrence** : chaque écriture est conditionnée par `version` (verrou optimiste). Un conflit renvoie `409 CONCURRENT_UPDATE`.
- **Atomicité** : statut et événement d’historique sont écrits dans la même transaction. Les notifications ne partent qu’après validation de celle-ci.
- **Historique non modifiable** : `shipment_events` n’est jamais mis à jour ni supprimé. Une erreur se corrige par un événement `CORRECTION` (permission `shipments:correct`, motif obligatoire, journal d’audit). Une correction ne peut jamais forcer `DELIVERED`.
- **`occurredAt` / `recordedAt`** : date réelle et date d’enregistrement. L’écart est affiché dans l’historique interne (scans synchronisés tard).
- **Idempotence** : les transitions, scans et preuves acceptent une clé `idempotencyKey`, unique par entreprise. Un rejeu renvoie le résultat d’origine.

### Numéros de suivi

Format `HXT-26-7KQ4M9TZ-R` : préfixe de l’entreprise, année, 8 caractères
aléatoires en base 32 Crockford (40 bits), caractère de contrôle pondéré
(`tracking-number.util.ts`). Aléatoires et non séquentiels : pas de compteur
global à verrouiller, et impossible de deviner un numéro voisin. L’unicité est
garantie par une contrainte en base, avec nouvel essai en cas de collision. Le
contrôle rejette la plupart des fautes de frappe avant toute requête.

## 4. Scan

`POST /scans` avec un contexte : `IDENTIFY`, `PICKUP`, `HUB_ARRIVAL`,
`HUB_DEPARTURE`, `LOAD`, `DELIVERY`, `RETURN`. Le QR code contient **uniquement**
l’URL publique de suivi (`/track/<numéro>`), jamais de donnée personnelle.

Résultats possibles :

- `ACCEPTED`, `ALREADY_PROCESSED` (rejeu ou colis déjà dans l’état visé, sans doublon d’événement), `IDENTIFIED` ;
- `PROOF_REQUIRED` : un scan de livraison ne prouve **jamais** la remise.

Erreurs typées : `NOT_ASSIGNED`, `INVALID_TRANSITION`, `TOUR_NOT_STARTED`,
`SCAN_CONTEXT_FORBIDDEN`, 404 pour un colis inconnu.

Côté navigateur : `BarcodeDetector` natif, repli sur jsQR, saisie manuelle
toujours disponible. La caméra n’est demandée qu’au clic sur « Scanner ».

## 5. Tournées et géolocalisation

Statuts de tournée : `PLANNED → READY → IN_PROGRESS ⇄ PAUSED → COMPLETED`, et
`CANCELLED` depuis les états non démarrés ou en pause.

- **Démarrer** (livreur, sa tournée uniquement, une seule à la fois) passe les colis affectés en `OUT_FOR_DELIVERY` et active le partage de position.
- **Terminer** est refusé tant qu’un colis est encore en livraison.
- **Annuler** ramène les colis affectés en agence.
- **Positions acceptées** uniquement pour la tournée du livreur, en cours, avec partage actif. Envoi par lots pour absorber les coupures réseau. Fenêtre temporelle contrôlée (tolérance de 2 min de décalage d’horloge). Précision supérieure à 500 m rejetée. Points quasi identiques ignorés (moins de 15 m et moins de 5 min).
- **Fréquence** : un envoi toutes les 30 s au plus (`lib/courier/locationTracker.ts`), filtré une seconde fois côté serveur. Limite de débit de 20 requêtes par minute.
- **Carte en direct** (`locations:read`) : dernière position, âge, précision. Une position est marquée ancienne au-delà de 5 min. Actualisation par interrogation toutes les 20 s.
- **Trajet complet d’une tournée** (`locations:history`) : chaque consultation est **journalisée**.
- **Conservation** : purge nocturne des positions au-delà de `locationRetentionDays` (30 jours par défaut, 1 à 365 jours, paramétrable par entreprise).
- **Transparence** : explication affichée **avant** la demande d’autorisation du navigateur, indicateur « GPS actif » permanent, arrêt du partage possible à tout moment.

**Limite assumée** : un navigateur mobile suspend JavaScript quand l’écran est
verrouillé ou l’application en arrière-plan. Une PWA ne garantit pas un suivi
continu ; c’est affiché au livreur. Le traceur est découplé de React (contrat
`start` / `stop` / `subscribe`) afin qu’une future application React Native,
avec localisation en arrière-plan, puisse le remplacer sans toucher aux écrans.

## 6. Preuves de livraison

- Politique par entreprise : `SIGNATURE_OR_PHOTO` (par défaut), `SIGNATURE`, `PHOTO`, `SIGNATURE_AND_PHOTO`, `NONE`. Le nom de la personne qui réceptionne est exigé par défaut. **Contrôlé par le serveur** (`PROOF_MISSING`).
- **Fichiers** : signature en PNG (512 Ko au plus), photo en JPEG, PNG ou WebP (6 Mo au plus). Le type réel est vérifié par les octets magiques, jamais par le type MIME annoncé ni par le nom. Les clés sont générées par le serveur. Le fichier est supprimé si la transaction échoue.
- **Côté téléphone**, la photo est réduite à 1 600 px et réencodée en JPEG, ce qui supprime aussi les métadonnées EXIF, y compris la position GPS.
- **Stockage privé** : S3 en production, disque local (`STORAGE_PROVIDER=local`) en développement. Accès uniquement par URL signée valable 5 min (permission `proofs:read`, journalisé). Jamais accessible avec le seul numéro de suivi.

## 7. Suivi public

`GET /tracking/:numero` est la seule route publique de données. Elle renvoie le
statut, les dates, les villes, le nom du transporteur et la date estimée
uniquement si elle a été saisie. Elle **n’expose ni** nom ni adresse ni
coordonnées du destinataire, ni position ou identité du livreur, ni commentaire
interne, ni preuve.

Protections : numéro mal formé rejeté avant tout accès à la base, même réponse
404 pour un numéro inconnu, 30 requêtes par minute et par IP, en-têtes
`X-Robots-Tag: noindex` et `Cache-Control: no-store`, page frontend en `noindex`.

### Suivi du livreur en direct

Décision produit du 3 novembre 2026, révisée le 16 novembre 2026 : le client qui saisit son numéro de suivi voit directement la carte. Aucun code n'est demandé par défaut (`GET /tracking/:n/recipient/live`). Le numéro est aléatoire (40 bits) et l'endpoint est limité à 30 requêtes par minute, ce qui empêche de deviner des numéros. En revanche, toute personne qui voit l'étiquette peut suivre le livreur.

Le réglage d'entreprise `settings.liveTrackingRequiresCode` (Paramètres → Livraison) remet la vérification « Recevoir » : code postal ou 4 derniers chiffres du téléphone, avec un jeton de 30 minutes. L'API répond alors `401 VERIFICATION_REQUIRED` et la page affiche le formulaire.

Avant le départ en livraison, la même vue montre le parcours : agence de départ, agence de livraison, destination et étape en cours.

- Disponible uniquement pendant `OUT_FOR_DELIVERY`, tournée `IN_PROGRESS` et partage actif.
- Données renvoyées : dernière position, trajet de la dernière heure, état en mouvement / à l'arrêt / position ancienne, nombre d'arrêts avant ce colis, distance jusqu'au point de livraison.
- Le livreur n'est jamais nommé.
- **À faire valider (juridique et RH)** : sans code, la position du livreur est visible de quiconque a le numéro de suivi. Le trajet de la dernière heure laisse aussi deviner les arrêts précédents. Il faut aussi informer les livreurs que leur position est visible des destinataires. Pour réduire ces risques, on peut raccourcir le trajet affiché (`TRAIL_MINUTES`) ou n'afficher que la position.

### Poste de dispatch (écran unique)

`/dashboard/dispatch` est la page d'accueil des utilisateurs qui ont `tours:manage`. Tout le flux tient sur un écran :

1. **Nouveau colis** : nom, téléphone et adresse avec suggestions (`GET /geo/search`, service Photon basé sur OpenStreetMap). L'épingle rouge se déplace sur la carte, ou un clic sur la carte place le point (`GET /geo/reverse`). Le colis est créé avec ses coordonnées ; on peut le confier à un livreur dès la création.
2. **Confier** : glisser un colis, ou une sélection, sur un livreur (`POST /dispatch/assign`). La tournée du jour est créée si besoin, sinon le colis rejoint la tournée ouverte. Les arrêts se réordonnent en les glissant ; « Optimiser » calcule l'ordre le plus court par la route (`POST /dispatch/tours/:id/optimize`, service trip d'OSRM).
3. **Lancer** : « Envoyer au livreur » passe la tournée en READY ; le livreur la démarre depuis son application. En démo (`GPS_SIMULATOR_ENABLED=true`), « Démo » démarre la tournée à la place du livreur. Les événements portent la source `SYSTEM` et `metadata.simulated = true`. Un véhicule virtuel, simulé côté serveur, fait ensuite tous les arrêts par la route, avec 20 s d'arrêt à chacun.

**Colis sur la carte.** Tout colis sans coordonnées est localisé automatiquement, à sa création (ancien formulaire, réservation en ligne, import…) puis à l'affichage du dispatch, par lots de 5. Une adresse n'est acceptée que si le pays, le code postal et le nom de rue concordent ; un résultat approchant ailleurs en ville est refusé. Si l'adresse reste introuvable, le bouton « Placer » zoome sur la ville et le colis se place d'un clic (`POST /dispatch/parcels/:id/locate`). `AUTO_GEOCODING=false` coupe la localisation automatique ; elle est toujours coupée en tests.

**Lisibilité.** À l'ouverture, la carte cadre la zone où se trouvent la plupart des colis : une adresse isolée dans une autre ville ne la dézoome pas. Un arrêt à plus de 50 km des autres est signalé. Confier des colis ou lancer une démo met la tournée concernée en avant et estompe les autres ; « Voir tout » revient à la vue d'ensemble. La liste reste figée pendant un glisser-déposer, et la notification nomme le colis confié.

**Démo réaliste.** Le véhicule se gare sur la route praticable la plus proche, puis le livreur termine à pied (1,4 m/s) jusqu'à la porte : rues piétonnes, cours. Côté client, la page affiche « Le livreur est tout proche » sous 400 m, puis « Le livreur est arrivé à votre adresse » sous 60 m.

Le tableau (`GET /dispatch/board`) est interrogé toutes les 4 s. L'itinéraire de chaque tournée (`GET /dispatch/tours/:id/route`) n'est recalculé que lorsque ses arrêts changent. Ces raccourcis réutilisent ToursService : mêmes règles, même journal d'audit et même isolation entre entreprises. Les conduites de démo vivent en mémoire et s'arrêtent si l'API redémarre.

### Simulateur GPS (démo et recette uniquement)

Sur **Carte en direct**, le bouton « Piloter (simulation) » ouvre une télécommande du véhicule d'une tournée en cours :

- le véhicule suit toujours le réseau routier : l'itinéraire vient d'OSRM (données OpenStreetMap) via `GET /locations/simulator/route`. On choisit la destination en cliquant sur un arrêt ou sur la carte, ou avec « Conduire jusqu'à l'arrêt N » ;
- ↑ rouler, ↓ freiner, Espace s'arrêter ; le véhicule ralentit dans les virages et à l'approche ; option « Enchaîner les arrêts » avec 30 s de pause par livraison ;
- chaque position passe par `POST /tours/:id/simulator/position` (permission `tours:manage`), avec les mêmes règles et le même filtre qu'un téléphone. Elle est enregistrée avec `source = 'simulator'` ;
- la carte de l'exploitation et la page de suivi du destinataire bougent donc comme en réel. Le destinataire voit le véhicule avancer en continu : rafraîchissement toutes les 5 s, et animation le long du trajet reçu.

Garde-fous :
- `GPS_SIMULATOR_ENABLED=true` est obligatoire. La valeur par défaut est `false`, à garder en production, car l'outil permet de fabriquer des positions ;
- chaque session est journalisée (`GPS_SIMULATION_STARTED`) ;
- `ROUTING_URL` pointe vers un OSRM auto-hébergé pour de vrais volumes. Le serveur public de démonstration a une politique d'usage raisonnable. Seules des coordonnées lui sont envoyées.

## 8. Notifications

Modèle « outbox » (`notifications`) : les lignes sont créées après la validation
de chaque changement de statut, avec une clé de déduplication (événement ×
canal). Une tâche toutes les 30 s les envoie et réessaie avec une attente
exponentielle (5 essais au plus, puis `FAILED`). Une panne du fournisseur ne
bloque jamais une livraison.

**Mode honnête** : tant que `NOTIFICATIONS_ENABLED` vaut autre chose que `true`,
ou qu’aucun fournisseur SMS n’est configuré, les lignes passent en `SKIPPED`
avec la raison. Rien n’est simulé comme « envoyé ». Le journal est visible dans
Paramètres → Notifications récentes.

## 9. Statistiques

Chaque indicateur est calculé à la demande à partir des données. Les formules
sont renvoyées par l’API (`definitions`) et affichées dans l’interface :

- **Taux de réussite** = livrés ÷ (livrés + colis passés en échec). Les tentatives et les retours ne comptent pas comme des échecs.
- **En retard** = date estimée dépassée et colis non clôturé.
- **Volume quotidien** : regroupé dans le fuseau de l’entreprise.

À fort volume, il faudra passer à des agrégats matérialisés.

## 10. Hors périmètre ou à faire

| Sujet | État |
|---|---|
| Appartenance multi-entreprises | Non implémenté : un utilisateur appartient à une seule entreprise |
| Inscription publique d’entreprise | Volontairement absente : l’entreprise et son propriétaire sont créés par la console plateforme (`/platform/organizations`) |
| WebSocket | Non utilisé : interrogation périodique maîtrisée (de 20 à 60 s). La structure (événements de domaine) permet d’ajouter une passerelle Socket.IO authentifiée par la suite |
| File de tâches Redis | Non nécessaire au volume actuel : tâches planifiées NestJS en mémoire. Pour plusieurs instances, prévoir BullMQ ou un verrou (la réservation des notifications est déjà atomique) |
| Optimisation d’itinéraire | Ordre manuel des arrêts. Le service des tournées isole le classement des arrêts (`reorder`), où un optimiseur pourrait se brancher |
| Facturation / abonnements | Non implémentée (aucun fournisseur de paiement connecté). Les quotas pourront s’appuyer sur `tenants.settings` |
| Envoi de preuves hors ligne | Volontairement non mis en file : la remise n’est définitive qu’une fois acceptée par le serveur. La clé d’idempotence rend les nouvelles tentatives sûres |
| PDF d’étiquette | Impression du navigateur (« Enregistrer au format PDF »), format 100 × 150 mm |
| Tests frontend automatisés | Aucun framework de test dans le starter frontend. Les parcours ont été vérifiés dans Chrome (voir le compte rendu de fin de travail) |
| Console plateforme : utilisateurs et paramètres globaux | Gérés par les routes existantes du starter (`/users`, `/system-settings`), sans écran dédié dans HexaTrace |

## 11. Conformité : points à faire valider (juridique et RH)

Le logiciel fournit des moyens techniques, mais **ne rend pas à lui seul le
service conforme**. Avant le lancement :

1. **Géolocalisation des salariés (France)** : base légale (en principe l’intérêt légitime, pas le consentement d’un salarié), information individuelle préalable, consultation du CSE, analyse d’impact (AIPD) probablement requise, finalités limitées. Aucun suivi hors temps de travail : c’est le comportement par défaut du logiciel. Durée de conservation à justifier (30 jours par défaut).
2. **Cameroun** : loi n° 2024/017 relative à la protection des données personnelles et formalités auprès de l’autorité de contrôle ; Code du travail pour la géolocalisation des salariés. Pour les livreurs indépendants, le statut et la base légale sont à qualifier.
3. **Registre des traitements**, contrats de sous-traitance (article 28 du RGPD) entre HexaTrace (sous-traitant) et chaque entreprise (responsable de traitement), hébergement et transferts hors de l’UE.
4. **Durées de conservation** des colis, destinataires, preuves et journaux d’audit à fixer. Seules les positions sont purgées automatiquement aujourd’hui ; l’effacement d’un destinataire est possible à la demande (anonymisation).
5. **Notifications** : base légale des e-mails et SMS transactionnels, mentions d’information.
6. Les textes `/privacy` et `/terms` sont des **brouillons signalés comme tels** dans l’interface.

## 12. Adaptations par pays

Rien n’est codé en dur pour la France :

- pays, fuseau horaire, devise et langue sont définis par entreprise ;
- le code postal est facultatif, et indiqué comme tel pour les pays qui n’en ont pas (Cameroun, Côte d’Ivoire, Gabon…) ;
- les numéros sont stockés au format E.164, avec conversion du format local selon le pays (préfixe 0 en France, aucun préfixe au Cameroun) ;
- les dates sont stockées en UTC et affichées dans le fuseau de l’entreprise ;
- les notifications partent dans la langue de l’entreprise.

Les pays viennent de l’API : `GET /api/v1/countries` (public, mis en cache 24 h, noms en fr/en selon `?lang` ou `x-lang`) renvoie les 243 pays avec indicatif, préfixe national, usage du code postal, devise et fuseau de la capitale. La liste est dans `backend/src/modules/countries/countries.data.ts` ; le même référentiel valide tous les champs pays côté serveur (`@IsCountryCode`). Côté frontend, `useCountries()` et `<CountrySelect>` l’utilisent partout.

Points à traiter pour le Cameroun : adresses souvent descriptives (utiliser le
champ d’indications d’accès et les coordonnées GPS du destinataire), SMS à
privilégier sur l’e-mail, paiement à la livraison (non couvert), connectivité
intermittente (file de scans hors ligne déjà en place).

## 13. Sécurité : configuration et exploitation

**Secrets.** Aucun secret n'est écrit dans le code. `JWT_SECRET`, `JWT_REFRESH_SECRET` et `MFA_ENCRYPTION_KEY` sont obligatoires dans tous les environnements sauf les tests. L'API refuse de démarrer sans eux. Génère-les avec `openssl rand -hex 32`. Les mots de passe initiaux des comptes seed viennent de `INITIAL_*_PASSWORD` et `DEMO_PASSWORD` ; à défaut, ils sont générés aléatoirement et affichés une seule fois. Tous les fichiers `.env*` sont ignorés par git, sauf les modèles vides (`.env.example`, `.env.docker`).

**Réseau.**
- Les ports Postgres et pgAdmin des fichiers docker-compose écoutent uniquement sur `127.0.0.1`. En production, la base n'a aucun port publié.
- `CORS_ORIGIN` est obligatoire en staging et en production : uniquement des origines `https://`, jamais `*`.
- HTTPS est forcé : nginx redirige le port 80, l'API redirige les lectures et refuse les écritures en HTTP (`FORCE_HTTPS`), et HSTS est fixé à 2 ans.
- Swagger est désactivé en production, sauf si `SWAGGER_ENABLED=true`.

**En-têtes.**
- **API :** helmet, avec HSTS, `X-Frame-Options: DENY` et sans `X-Powered-By`.
- **Web :** CSP par requête (`src/proxy.ts`, `src/lib/security-headers.ts`), avec `frame-ancestors 'none'` et une liste fermée pour les appels réseau (API uniquement). S'y ajoutent `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, et HSTS en production.
- **Limite de la CSP :** `script-src` garde `'unsafe-inline'`, imposé par les scripts d'amorçage de Next.js et de l'injection d'environnement. L'étape suivante serait une CSP à nonce.

**Comptes.**
- **Verrouillage commun :** les essais de mot de passe, de code OTP et de code de double authentification comptent tous dans le même verrouillage par compte. Le compteur n'est remis à zéro qu'une fois la connexion entièrement réussie.
- **Codes à usage unique :** un code TOTP n'est accepté qu'une fois (anti-rejeu par instance). Les codes email et OTP sont consommés de façon atomique.
- **Re-vérification :** activer ou changer sa double authentification exige un step-up.
- **Révocation immédiate :** un changement de mot de passe invalide immédiatement les jetons existants.
- **Pas d'escalade de droits :** un rôle ne peut contenir que des permissions détenues par celui qui le crée ou l'attribue. Les permissions « plateforme » (organisations, flags, réglages) ne sont effectives que pour les comptes SYSTEM.

**Suivi public.** Sans vérification, la destination est floutée à environ 500 m et la trace du livreur commence après sa dernière livraison. Le destinataire vérifié voit l'adresse exacte. La vérification se fait avec les 4 derniers chiffres du téléphone ; le code postal n'est accepté que s'il n'y a pas de téléphone. Un colis accepte au maximum 10 demandes du destinataire.

**Fichiers.** Le type est déterminé par le contenu (octets magiques), jamais par le navigateur. Quota par compte : 200 fichiers ou 200 Mo.

**Journaux.** Les secrets sont masqués en `[REDACTED]`. Les données personnelles (email, téléphone, nom, adresse, coordonnées) sont masquées en `[PII]`. Les messages identifient les comptes par leur id.

**Sauvegardes.** `scripts/db-backup.sh` produit un `pg_dump` compressé, conservé 14 jours.
- **Production :** service `db-backup` de `docker-compose.prod.yml`.
- **Poste de dev :** cron nocturne (`BACKUP_CONTAINER=hexatrace-postgres`).
- **Restauration :** `pg_restore --no-owner --dbname <url> <fichier>.dump`, toujours dans une base vide.
- **Copie externe :** garde une copie hors du serveur.
