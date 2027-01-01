# 01 — Architecture

## Vue d'ensemble

e-Kephale est une application web progressive (PWA) construite avec **Next.js 16** (App Router, Cache Components, Partial Prerendering) et **React 19**.

```
                        ┌─────────────────────────────────────────────┐
   Internet / LAN ─────▶│ Caddy (80/443)  — TLS, reverse proxy       │
                        └──────────────────┬──────────────────────────┘
                                           │ réseau « edge »
                        ┌──────────────────▼──────────────────────────┐
                        │ Next.js app (standalone, non-root, RO fs)   │
                        └──────┬───────────────┬───────────────┬──────┘
                               │ réseau « backend » (internal: true)
                 ┌─────────────▼────┐ ┌────────▼───────┐ ┌─────▼─────────┐
                 │ PostgreSQL 17    │ │ Redis 7        │ │ MinIO (S3)    │
                 │ + Prisma 7       │ │ cache / limits │ │ bucket privé  │
                 └──────────────────┘ └────────────────┘ └───────────────┘
```

## Composants

### Application (`app/`)

| Élément | Rôle |
| --- | --- |
| `app/layout.tsx` | Métadonnées e-Kephale, polices Geist, providers (thème, tooltips, toasts, PWA) |
| `app/(app)/` | Shell protégé : `/` (reels), `/carte`, `/panier`, `/commandes`, `/commerce`, `/livraison`, `/boutiques/[id]`, `/produits/[id]`, `/messages`, `/profil`, `/parametres` |
| `app/connexion/`, `app/inscription/` | Pages publiques d'authentification (e-mail ou téléphone + mot de passe) |
| `app/globals.css` | Tailwind CSS v4, variables de thème shadcn (OKLCH), styles Leaflet/animations |
| `app/manifest.ts` | Manifeste PWA (`/manifest.webmanifest`) avec raccourcis |
| `app/api/` | Healthcheck, auth, compte, reels, commerces, produits, livreurs, commandes/livraison, conversations, proxy de routage `/api/routing/route` |
| `proxy.ts` | Garde de session (cookie), blocage scanners, `x-request-id` |

> Détail des pages, composants et routes métier : [`10-fonctionnalites.md`](./10-fonctionnalites.md).

### Bibliothèques internes (`lib/`)

| Module | Rôle |
| --- | --- |
| `lib/env.ts` | Validation Zod des variables d'environnement serveur |
| `lib/prisma.ts` | Client Prisma 7 + adaptateur PostgreSQL (singleton paresseux) |
| `lib/redis.ts` | Client Redis (ioredis) paresseux, échec immédiat si absent, healthcheck borné |
| `lib/s3.ts` | Client S3/MinIO, URLs présignées, healthcheck |
| `lib/security.ts` | Hachage bcrypt, jetons, comparaison constante, hachage SHA-256 |
| `lib/rate-limit.ts` | Rate limiting Redis (fenêtre glissante atomique en Lua) avec repli mémoire par instance |
| `lib/audit.ts` | Écriture de journaux d'audit |
| `lib/auth.ts` | Fondations de sessions (cookies HttpOnly, jetons hachés) |
| `lib/geo.ts` | Distance Haversine, frais de livraison automatiques, formatage FCFA/km |
| `lib/commerce-codes.ts` | Références de commande `EK-XXXXXX` et matricules uniques à 5 caractères |
| `lib/order-view.ts` | Sérialisation des commandes et contexte d'autorisation livreur |
| `lib/order-status.ts` | Libellés, tons et statuts actifs (dont `AT_BUSINESS`) |
| `lib/cart-store.ts` | Panier local `localStorage` partagé (`useSyncExternalStore`) |
| `lib/product-images.ts` | Constantes et validation des visuels produits (JPEG/PNG/WebP, magic bytes, 5 Mo, 4 max), sérialisation `imageUrls` |
| `lib/mali-geo.ts` | Données géographiques du Mali embarquées (frontière, régions, villes, réseau routier OSM par classe, emprises urbaines, quartiers, fleuves, bornes) — conservées pour le fond local |
| `components/map/activity-map-container.tsx` | Conteneur Leaflet compatible React Activity (routes masquées/réaffichées sans recréer la carte) |
| `lib/routing.ts` | Client OSRM côté serveur, cache Redis, repli en ligne directe, formatage distance/durée |
| `lib/api-cache.ts` | Réponses JSON avec `ETag` / `304 Not Modified` et cache navigateur des images (`imageCacheControl`) |
| `lib/client-cache.ts` | Cache client en mémoire (stale-while-revalidate + ETag) partagé entre les écrans |
| `lib/auth-cache.ts` | Session utilisateur en cache par onglet, revalidée avec `If-None-Match` |
| `hooks/use-cached-query.ts` | Hook générique de requête JSON mise en cache (revalidation silencieuse, `refresh`, `mutate`) |

### Services externes

| Service | Usage | Configuration |
| --- | --- | --- |
| OSRM public | Calcul d'itinéraire routier réel (proxy serveur uniquement) | `OSRM_BASE_URL`, `OSRM_TIMEOUT_MS` |
| Tuiles OpenStreetMap | Fond de carte temporaire | `https://tile.openstreetmap.org` autorisé dans la CSP `img-src` |

La carte utilise **temporairement les tuiles OpenStreetMap** (`https://tile.openstreetmap.org`, autorisées dans la CSP `img-src`) en attendant la finalisation du fond de carte Mali auto-hébergé. Les données du fond local restent embarquées pour la reprise : frontières et régions geoBoundaries (CC BY 4.0) dans `lib/data/mali-boundaries.json`, réseau routier OpenStreetMap (ODbL 1.0, extraits Overpass simplifiés) dans `lib/data/mali-roads.json` et `lib/data/mali-streets.json`. `components/map/activity-map-container.tsx` remplace `MapContainer` de react-leaflet pour rester compatible avec React `<Activity>` (Cache Components).

### Infrastructure (`docker/`, `docker-compose.yml`)

- **Caddy** : terminaison TLS automatique, unique service exposé publiquement.
- **PostgreSQL 17** : rôle applicatif non-superuser créé à l'initialisation.
- **Redis 7** : mot de passe obligatoire, commandes dangereuses désactivées.
- **MinIO** : bucket privé + utilisateur applicatif à privilèges limités.
- **migrate** : service one-shot `prisma migrate deploy` avant démarrage de l'app.

## Stack technique

| Couche | Technologie |
| --- | --- |
| Framework | Next.js 16.5.3, React 19.3.1 |
| Langage | TypeScript strict |
| UI | shadcn/ui (style new-york), Tailwind CSS v4, Radix UI, lucide-react |
| ORM | Prisma 7.10.1 + `@prisma/adapter-pg` |
| Base de données | PostgreSQL 17 |
| Cache / rate limit | Redis 7 (ioredis) |
| Stockage objet | S3 / MinIO (`@aws-sdk/client-s3`) |
| PWA | Manifeste Next.js + service worker natif |
| Conteneurs | Docker multi-stage, Docker Compose |

## Flux d'une requête

1. La requête arrive sur **Caddy** (TLS).
2. Caddy la transmet à l'application Next.js via le réseau `edge`.
3. `proxy.ts` filtre les chemins suspects et ajoute un identifiant de requête.
4. Next.js rend la page (statique ou dynamique) ou exécute une route API.
5. Les accès aux données passent par `lib/prisma.ts`, `lib/redis.ts` et `lib/s3.ts` sur le réseau `backend` isolé.

## Choix de rendu

- `cacheComponents: true` est activé : les routes sont dynamiques par défaut et les parties statiques sont prérendues.
- `/` est statique ; `/api/health` est évalué à chaque requête via `await connection()`.
- La CSP n'utilise pas de nonce (incompatible avec le PPR) ; voir [07-securite.md](./07-securite.md) pour les évolutions possibles (SRI).
