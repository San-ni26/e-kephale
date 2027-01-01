# e-Kephale

Application web progressive (PWA) sécurisée construite avec **Next.js 16**, **React 19**, **shadcn/ui**, **Tailwind CSS v4**, **Prisma 7 / PostgreSQL**, **Redis**, **S3/MinIO** et **Leaflet**, le tout conteneurisé avec **Docker**.

> 📚 Toute la documentation est centralisée dans [`docs/`](./docs/README.md). Voir en particulier la fiche des fonctionnalités : [`docs/10-fonctionnalites.md`](./docs/10-fonctionnalites.md).

## Fonctionnalités

- **Authentification** : inscription avec e-mail **et** numéro de téléphone obligatoires (indicatif du Mali : `+223`) ; connexion avec **e-mail ou numéro de téléphone** + mot de passe (sessions hachées, bcrypt, rate limiting Redis, audit).
- **Accueil** : fil vertical de reels (lecture automatique, likes, commentaires, partage, publication de vidéos jusqu'à 30 Mo) avec **« Passer la commande »** vers la fiche du produit lié.
- **Carte** : carte interactive des commerces — **tuiles OpenStreetMap** en attendant la finalisation du fond Mali auto-hébergé (données geoBoundaries + réseau routier OSM embarqué conservées), recherche, filtres, fiche commerce, vitrine boutique, itinéraire et bouton « Discuter ». Zoom molette/pincement/boutons, recentrage et « Ma position » sur toutes les cartes.
- **Panier & commandes** : panier local dans la barre de navigation (badge), une boutique par commande, adresse + géolocalisation, frais de livraison automatiques (`frais de base + prix/km`) ou manuels, suivi des commandes avec **carte du livreur en direct** (mises à jour **SSE/Redis Pub/Sub**, polling de repli 15 s), itinéraire routier réel, alerte d'arrivée du livreur et clôture d'achat par le client.
- **Espace commercial** : création d'un compte commerce depuis les paramètres, catalogue produits (CRUD) avec **jusqu'à 4 images par produit** (JPEG/PNG/WebP, 5 Mo max, stockées dans le bucket privé S3 et servies via l'API authentifiée), publication de reels liés aux produits, ajout de livreurs avec **matricule unique à 5 caractères**, gestion des commandes (validation « Colis remis au livreur » au statut `AT_BUSINESS`), suivi live des livreurs et facturation de livraison.
- **Espace livreur** : activation en indépendant ou par matricule de boutique, commandes disponibles compactes groupées par boutique et triées par **proximité réelle** (géolocalisation continue), mises à jour temps réel SSE (polling de repli 15 s), fiche détaillée au clic, carte des boutiques proches, prise/relâche, statut **« À la boutique »**, itinéraire routier réel **livreur → boutique puis boutique → client** (OSRM via proxy serveur), partage de position toutes les 5 s, arrivée + appel client, confirmation de livraison.
- **Messages** : discussions avec les commerçants (liste + fil, non-lus, **temps réel SSE** avec polling de repli 15–30 s, recherche par nom, quartier ou **numéro de téléphone complet**, envoi de messages texte, de **photos**, de **vidéos** et de **messages vocaux**).
- **Profil** : page façon réseau social avec photo de profil (upload S3 privé), bio, statistiques (abonnés, abonnements, j'aime), onglets Vidéos / Boutique (vidéos où un produit est associé) / J'aime, liste des abonnés et accès aux paramètres.
- **Paramètres** : édition du profil et de la bio, activité (commerce / livreur), changement de mot de passe, thème clair/sombre/système, installation PWA, déconnexion.
- **Navigation fixe en bas d'écran** (Accueil, Carte, Panier, Messages, Profil), dock flottant sur ordinateur, interface responsive et en français.

> **Règle de connexion** : à l'inscription, le numéro de téléphone est obligatoire en plus de l'e-mail. Ensuite, la connexion accepte **soit l'e-mail, soit le numéro de téléphone**, toujours accompagné du mot de passe.

## Stack

- **UI** : shadcn/ui (style new-york, thème noir & blanc provisoire), Radix UI, lucide-react
- **Carte** : Leaflet + react-leaflet, tuiles OpenStreetMap temporaires (CSP limitée à `tile.openstreetmap.org`), conteneur compatible React Activity, contrôles personnalisés ; fond Mali vectoriel local conservé dans `lib/mali-geo.ts` et `lib/data/` pour la reprise
- **Données** : Prisma 7 + `@prisma/adapter-pg` + PostgreSQL 17
- **Cache / rate limiting** : Redis 7 (ioredis)
- **Stockage objet** : S3 / MinIO (AWS SDK v3, URLs présignées)
- **PWA** : manifeste Next.js, service worker, page hors ligne, icônes
- **Sécurité** : en-têtes HTTP/CSP, validation Zod de l'environnement, bcrypt, sessions hachées, rate limiting, Docker durci
- **Infra** : Caddy (TLS) + réseaux Docker isolés + conteneurs non-root en lecture seule

## Démarrage rapide

### Avec Docker (stack complète)

```bash
cp .env.example .env   # puis remplacez les valeurs CHANGE_ME
docker compose up -d --build
```

L'application est servie par Caddy sur `https://localhost` (certificat interne).

### En développement

```bash
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres redis minio minio-init
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Puis ouvrir http://localhost:3000.

### Données de démonstration

```bash
npm run db:seed   # ou : docker compose --profile tools run --rm seed
```

| E-mail | Téléphone | Mot de passe |
| --- | --- | --- |
| `demo@ekephale.app` | `+22370000001` | `Demo1234!` |
| `awa@ekephale.app` | `+22370000002` | `Demo1234!` |
| `kevin@ekephale.app` | `+22370000003` | `Demo1234!` |
| `lea@ekephale.app` | `+22370000004` | `Demo1234!` |

> Développement uniquement ; les identifiants ne sont pas affichés dans l'interface. Le seed est idempotent et crée aussi 9 commerces à Bamako (dont la boutique du compte démo), 11 produits, 6 reels (tous liés à des produits), des abonnements entre comptes, des conversations, une livreuse (`lea@ekephale.app`, matricules `LK7P2` et `P4N13`) et 2 commandes de démonstration (`EK-SEED01`, `EK-SEED02`).

### Itinéraire routier (OSRM)

Le proxy `GET /api/routing/route` interroge **OSRM public** (`OSRM_BASE_URL`, `OSRM_TIMEOUT_MS`) avec cache Redis (1 h) et repli en ligne directe si OSRM est indisponible. La carte charge temporairement ses tuiles depuis `tile.openstreetmap.org` (autorisé dans la CSP) en attendant la finalisation du fond Mali local ; pour la production, hébergez votre propre instance OSRM et pointez `OSRM_BASE_URL` dessus.

### Notifications push

Les notifications push natives utilisent Web Push API et service workers. Configuration :

```bash
# Générer les clés VAPID
npm run generate:vapid

# Ajouter les clés dans .env
VAPID_PUBLIC_KEY=BNxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_PRIVATE_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_SUBJECT=mailto:votre-email@example.com
```

> 📘 Voir [`docs/PUSH_NOTIFICATIONS.md`](./docs/PUSH_NOTIFICATIONS.md) pour le guide complet et [`docs/RENDER_DEPLOYMENT.md`](./docs/RENDER_DEPLOYMENT.md) pour le déploiement sur Render.

## Scripts

| Commande | Description |
| --- | --- |
| `npm run dev` | Développement |
| `npm run build` | Build production (standalone) |
| `npm run start` | Démarre le build |
| `npm run lint` | ESLint |
| `npm run test` | Tests unitaires (`tests/*.test.ts`) |
| `npm run typecheck` | TypeScript |
| `npm run db:generate` | Génère le client Prisma |
| `npm run db:migrate` | Migration de développement |
| `npm run db:deploy` | Applique les migrations |
| `npm run db:seed` | Charge les données de démonstration (dev) |
| `npm run db:studio` | Prisma Studio |
| `npm run docker:up` | `docker compose up -d --build` |
| `npm run docker:down` | `docker compose down` |
| `npm run docker:logs` | Logs en direct |
| `npm run backup` | Sauvegarde PostgreSQL + MinIO (checksums, rétention) |
| `npm run restore -- <dossier>` | Restaure une sauvegarde (destructif, confirmation demandée) |
| `npm run check:prod` | Contrôle `.env` avant mise en production |
| `npm run smoke` | Test de fumée post-déploiement (`/api/health`, pages publiques) |
| `npm run generate:vapid` | Génère les clés VAPID pour les notifications push |

## Structure

```
app/                     Pages (auth, app shell), layout, globals.css, manifest, routes API
app/(app)/               Feed (/), carte, panier, commandes, commerce, livraison, boutiques, produits, messages, profil, paramètres
app/connexion, app/inscription
components/ui/           Composants shadcn/ui
components/auth/         AuthShell, LoginForm, RegisterForm
components/feed/         Feed, ReelSlide, CommentsSheet, PublishDialog
components/map/          MapPage, MaliMap (carte + contrôles), ActivityMapContainer, MaliRoadsLayer (conservé), BusinessMap, BusinessCard
components/cart/         Panier et passage de commande
components/orders/       OrderCard, OrdersPage (suivi live + itinéraire)
components/commerce/     Espace commercial (liste, dashboard, formulaire boutique)
components/delivery/     Espace livreur, inscription livreur, DeliveryMap, NearbyShopsMap, useRoadRoute
components/shop/         Vitrine boutique, fiche produit
components/messages/     Messagerie
components/profile/      Profil (avatar, statistiques, vidéos, boutique)
components/settings/     Paramètres, ActivitySection
components/              AppShell (nav + badge panier), providers (thème, PWA)
hooks/                   Hooks (use-mobile)
lib/                     env, prisma, redis, s3, security, rate-limit, audit, auth, validation, format, types, geo, cart-store, order-status, order-view, commerce-codes, mali-geo, routing
lib/data/                Géométries geoBoundaries (CC BY 4.0) et réseau routier OpenStreetMap (ODbL) pour le futur fond local
public/reels/            Vidéos d'exemple du fil de démonstration
prisma/                  Schéma, migrations, seed.ts
tests/                   Tests unitaires Node (helpers métier, validation, images)
scripts/                 Sauvegarde/restauration, contrôle production, test de fumée
docker/                  Configurations Caddy, PostgreSQL, Redis, MinIO
docs/                    Documentation centralisée (.md)
proxy.ts                 Garde de session (cookie), scanners, x-request-id
next.config.ts           Sécurité/CSP, standalone, Turbopack/Tailwind v4
docker-compose.yml       Stack durcie (production) + profil tools (seed)
docker-compose.dev.yml   Override développement (ports 127.0.0.1)
Dockerfile               Build multi-stage (deps, builder, migrator, runner)
```

## Sécurité et production

Voir [`docs/07-securite.md`](./docs/07-securite.md) pour l'ensemble des mesures et la checklist de production, et [`docs/11-production.md`](./docs/11-production.md) pour la mise en production, les sauvegardes/restauration, la supervision, la CI/CD (`.github/workflows/ci.yml`), les runbooks et la montée en charge.

```bash
npm run check:prod      # vérifie .env avant déploiement
npm run backup          # sauvegarde PostgreSQL + MinIO
npm run smoke           # test de fumée après déploiement
```

## Licence

Tous droits réservés — e-Kephale.
