# 08 — API et infrastructure applicative

> Les routes de l'application (authentification e-mail/téléphone, reels, commerces, conversations, compte) sont détaillées dans [`10-fonctionnalites.md`](./10-fonctionnalites.md). Cette fiche décrit les routes et modules d'infrastructure historiques.

## Routes API

### `GET /api/health`

- Toujours évaluée à la requête (`await connection()`), jamais mise en cache.
- Vérifie en parallèle :
  - **PostgreSQL** : `SELECT 1` via Prisma
  - **Redis** : `PING` → `PONG` avec un délai borné (1,5 s) ; échec immédiat si Redis est absent
  - **S3/MinIO** : `HeadBucket`
- Réponse `200` si tout est `ok`, sinon `503` avec `status: "degraded"`.
- `Cache-Control: no-store`.
- Utilisée par le healthcheck Docker de l'application.

```json
{
  "status": "ok",
  "services": { "database": true, "redis": true, "s3": true },
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

### `GET /api/realtime`

Flux **Server-Sent Events** d'invalidation temps réel :

- authentification par session (`401` sinon) ;
- canaux Redis Pub/Sub abonnés : canal personnel `rt:user:<userId>`, canaux `rt:business:<businessId>` des commerces possédés, canal catalogue `rt:catalog` (produits et boutiques) et `rt:delivery` si le profil livreur est actif (ajouté dynamiquement si le profil est activé en cours de connexion) ;
- messages émis : uniquement des signaux `{ type, at }` (`connected`, `orders`, `location`, `messages`, `products`, `business`, `deliverers`, `profile`, `unavailable`) — aucune donnée métier sensible n'est transportée ; les clients rechargent via les API authentifiées ;
- Redis indisponible : réponse immédiate `{ type: "unavailable" }` puis fermeture du flux (pas d'attente de reconnexion côté requête) ; le client ferme l'`EventSource` et réessaie après 60 s ;
- heartbeat commentaire toutes les 25 s, nettoyage de l'abonnement Redis à la déconnexion (`abort`/`cancel`) ;
- en-têtes `text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` ; Caddy est configuré avec `flush_interval -1` pour ne pas tamponner le flux ;
- producteurs (`lib/realtime.ts`, `publishRealtime`) : commandes (création, statut, position), messagerie (création de discussion, envoi de message texte ou média → canaux des participants), catalogue (produits, images, boutiques → `rt:catalog` + canal commerce + propriétaire), livreurs et profil livreur ; côté client, hook `hooks/use-realtime.ts` (debounce 300 ms, fermeture du flux quand l'onglet est masqué, réouverture et rafraîchissement au retour, reconnexion différée si `unavailable`/erreur).

### Médias de messagerie

- `POST /api/conversations/[id]/media` : upload `multipart/form-data` (`file`) par un participant ; validation **magic bytes** (`lib/message-media.ts`), limites 5 Mo (photos JPEG/PNG/WebP), 30 Mo (vidéos MP4/MOV/WebM), 10 Mo (audio WebM/OGG/MP4/MP3/WAV) ; stockage S3 privé `messages/<conversationId>/<userId>/<uuid>.<ext>` ; renvoie `{ message }` avec `kind`, `mediaUrl`, `mimeType`, `mediaSize`.
- `GET /api/messages/[id]/media` : flux S3 privé pour les participants uniquement, support `Range` (206) pour audio/vidéo, `Cache-Control: private, max-age=31536000, immutable` (le contenu d'un message est immuable), `X-Content-Type-Options: nosniff`.
- `lib/message-media.ts` : constantes, types autorisés et détection par signature ; `lib/message-view.ts` : sérialisation `ChatMessage`.

### `POST /api/uploads/presign`

Exemple complet de route sécurisée :

- authentification par session (`getCurrentUser`) ;
- rate limiting (`20 req / 60 s / utilisateur`) ;
- validation Zod (`fileName`, `contentType`, `size`) ;
- liste blanche de types MIME ;
- taille max : 10 Mo ;
- clé d'objet générée côté serveur ;
- URL S3 présignée valable 300 s ;
- création de l'enregistrement `Upload` + journal d'audit ;
- réponses avec `Cache-Control: no-store`.

Requête :

```json
{
  "fileName": "photo.png",
  "contentType": "image/png",
  "size": 123456
}
```

Réponse `201` :

```json
{
  "uploadUrl": "https://...",
  "key": "uploads/<userId>/<uuid>.png",
  "expiresIn": 300
}
```

### Visuels produits (`/api/products/[id]/images`)

- `POST /api/products/[id]/images` : upload `multipart/form-data` (`image`) par le propriétaire de la boutique ; JPEG/PNG/WebP uniquement, 5 Mo max, 4 visuels par produit, vérification par **magic bytes**, stockage S3 privé `products/<userId>/<uuid>.<ext>`, enregistrement `Upload` + audit, rate limiting (`60 req / 10 min / utilisateur`) ; renvoie `{ product }` avec `imageUrls` versionnées.
- `DELETE /api/products/[id]/images/[index]` : retire un visuel (même contrôle propriétaire + rate limiting), met à jour `Product.imageKeys`, supprime l'objet S3 et la ligne `Upload` associée.
- `GET /api/products/[id]/images/[index]` : sert le visuel depuis S3 (session obligatoire, `Content-Type` image, `Cache-Control: private, max-age=31536000, immutable` pour une URL versionnée `?v=`, sinon `private, max-age=300`, `X-Content-Type-Options: nosniff`) ; refusé si la boutique est en pause sauf pour son propriétaire.
- Les visuels d'avatar, de boutique et de produit suivent la même règle de cache (`lib/api-cache.ts`, `imageCacheControl`).
- Champs `Product.imageKeys` (`String[]`, migration `0004_product_images`), sérialisés en `imageUrls` dans toutes les réponses produit (`lib/product-images.ts`).

### Cache HTTP et cache client (économie de données)

- **ETag serveur** (`lib/api-cache.ts`, `jsonWithEtag`) : toutes les réponses JSON de lecture authentifiées renvoient un ETag fort SHA-1, `Cache-Control: private, no-cache` et `Vary: Cookie`. Le client envoie `If-None-Match` : si la ressource est inchangée, le serveur répond `304 Not Modified` sans corps.
- Routes concernées : `GET /api/auth/me`, `/api/reels`, `/api/reels/[id]/comments`, `/api/profile`, `/api/businesses`, `/api/businesses/[id]`, `/api/commerce/businesses`, `/api/commerce/businesses/[id]`, `/api/commerce/products`, `/api/products/[id]`, `/api/orders`, `/api/orders/[id]`, `/api/delivery/profile`, `/api/delivery/orders`, `/api/conversations`, `/api/conversations/[id]/messages`, `/api/users/search`.
- **Cache client en mémoire** (`lib/client-cache.ts`) : `Map` de module clé → `{ data, updatedAt, etag }` avec `readCache`, `writeCache`, `updateCache`, `isCacheFresh`, `clearCache` et `revalidateCache` (revalidation conditionnelle `If-None-Match` / `304`). Il survit aux navigations et aux bascules de React Activity, ce qui permet d'afficher immédiatement la dernière version connue sans écran de chargement. Toute mutation locale passe l'ETag à `null` pour forcer un `200` à la prochaine revalidation.
- **Hook générique** (`hooks/use-cached-query.ts`, `useCachedQuery<T>(cacheKey, input, options)`) : SWR + ETag, `staleMs`, `enabled` (pour les requêtes conditionnelles), gestion des changements de clé (`id` de conversation, de boutique ou de produit), `revalidate()` silencieuse (SSE/polling), `refresh()` avec spinner uniquement sans données connues et `mutate()` mettant à jour état + cache après une action.
- **Session** (`lib/auth-cache.ts`) : `/api/auth/me` est mis en cache par onglet ; `AppShell` affiche immédiatement la dernière session connue puis revalide en arrière-plan, et purge le cache à la déconnexion ou sur `401`.
- Écrans couverts par le cache client : fil de reels, profil, carte des commerces, commandes client, panier (boutique + commandes), liste et tableau de bord commercial, vitrine boutique, fiche produit, espace livreur (profil + commandes), messagerie (boîte de réception, fil, liste des commerces, recherche d'utilisateurs par téléphone), commentaires, activité des paramètres et sélecteur de produits du dialogue de publication.
- **Itinéraires** : `components/delivery/use-road-route.ts` conserve les tracés en mémoire par couple de points (point de départ quantifié à ~55 m pour limiter les appels pendant un trajet GPS) et garde le dernier tracé de la même destination pendant un calcul silencieux.
- Le service worker ne met toujours en cache aucune réponse `/api/`, `/_next/data/` ou `/auth/` : le cache client reste en mémoire (réinitialisé au rechargement complet de l'onglet).

### `GET /api/routing/route`

Proxy serveur d'itinéraire routier réel via OSRM public :

- authentification par session (`401` sinon) ;
- rate limiting (`120 req / min / utilisateur`) ;
- paramètres `fromLat`, `fromLon`, `toLat`, `toLon` validés par Zod ;
- cache Redis par paire de coordonnées (1 h pour un tracé OSRM, 60 s pour un repli) ;
- appel `GET {OSRM_BASE_URL}/route/v1/driving/{fromLon},{fromLat};{toLon},{toLat}?overview=full&geometries=geojson&alternatives=false&steps=false` avec délai `OSRM_TIMEOUT_MS` ;
- repli en ligne directe (`source: "fallback"`, distance Haversine, durée estimée) si OSRM échoue ou dépasse le délai ;
- réponse `{ route: { source: "osrm" | "fallback", distanceM, durationS, coordinates } }`, `Cache-Control: no-store`.

## Modules `lib/`

### `lib/env.ts`

Validation Zod paresseuse et mise en cache des variables serveur. Expose aussi `publicEnv` pour les valeurs publiques.

### `lib/prisma.ts`

- Adaptateur `PrismaPg` (`@prisma/adapter-pg`).
- Singleton paresseux (`getPrisma()` + proxy `prisma`) : aucune connexion pendant le build.
- Logs : `warn`/`error` en développement, `error` en production.

### `lib/redis.ts`

- ioredis configuré en **échec immédiat** : `enableOfflineQueue: false`, `maxRetriesPerRequest: 1`, `connectTimeout: 2000`, reconnexion exponentielle plafonnée à 30 s.
- Support `REDIS_URL` ou `REDIS_HOST`/`REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS`.
- `getRedis()` paresseux, `isRedisReady()`, `pingRedis(timeoutMs)` (borne le healthcheck à 1,5 s) et `closeRedis()`.
- Journalise les erreurs sans faire planter le processus. Redis reste un accélérateur facultatif : tout appelant bascule sur un repli si Redis est absent.

### `lib/s3.ts`

- Client AWS S3 v3 compatible MinIO (`forcePathStyle`).
- `checkS3Health()`, `createPresignedUploadUrl()`, `createPresignedDownloadUrl()`, `deleteS3Object()`.
- Configuré par `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`.

### `lib/realtime.ts`

- Constantes de canaux (`userChannel`, `businessChannel`, `DELIVERY_CHANNEL`).
- `publishRealtime(channels, type)` : publication Redis Pub/Sub dédupliquée, bornée à 1 s, ignorée immédiatement si Redis n'est pas prêt, n'échoue jamais l'appel appelant (erreurs journalisées).

### `lib/security.ts`

- `hashPassword` / `verifyPassword` (bcrypt, 12 rounds)
- `generateToken`, `hashToken` (SHA-256)
- `safeEqual` (temps constant)
- `sha256Hex`, `generateRequestId`

### `lib/auth.ts`

Sessions serveur :

- `createSession(userId, meta)` → jeton + expiration
- `getSessionUser(token)`
- `revokeSession(token)`, `revokeAllUserSessions(userId)`
- `setSessionCookie(token, expiresAt)`, `clearSessionCookie()`
- `getCurrentUser()` (lit le cookie)

Constantes : `SESSION_COOKIE_NAME = "ekephale_session"`, `SESSION_TTL_MS` = 7 jours.

### `lib/rate-limit.ts`

- `rateLimit({ key, limit, windowSeconds })` : fenêtre glissante atomique en Lua sur Redis ; si Redis est indisponible, repli immédiat sur un compteur **mémoire local par instance** (les limites restent actives sans provoquer de latence).
- `getClientIp(headers)` (lit `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`)

### `lib/audit.ts`

- `recordAudit(input)` : écrit dans `audit_logs`, n'échoue jamais l'opération appelante.

### `lib/routing.ts`

- `fetchRoadRoute(from, to)` : appel OSRM côté serveur, cache Redis (`ek:route:v1:...`), timeout et repli en ligne directe.
- Formatage distance/durée pour les badges de la carte d'itinéraire.

### `lib/mali-geo.ts`

- Données géographiques du Mali embarquées : frontière et régions (geoBoundaries CC BY 4.0), villes, réseau routier par classe (`trunk`, `primary`, `secondary`, `tertiary`, `local`) issu d'OpenStreetMap (ODbL 1.0), emprises urbaines, quartiers de Bamako, fleuves, pays voisins et bornes de cadrage.
- `lib/data/mali-roads.json` : routes nationales et axes principaux. `lib/data/mali-streets.json` : ~50 000 rues locales de Bamako. Ces données sont **conservées pour la reprise** du fond local ; la carte affiche actuellement les tuiles OpenStreetMap via `TileLayer` (`components/map/mali-map.tsx`).
- `components/map/activity-map-container.tsx` : conteneur Leaflet compatible React `<Activity>` (Cache Components) — l'instance de carte survit au masquage d'une route et n'est détruite que lorsque son conteneur quitte le DOM, évitant les erreurs « Map container is being reused ».
- `components/map/mali-roads-layer.tsx` : rendu canvas Leaflet par classes avec liseré (casing) + chaussée, épaisseurs progressives selon le zoom et filtrage des routes hors fenêtre. `components/map/mali-map.tsx` expose les contrôles personnalisés (zoom +/−, recentrage, ma position) et autorise molette, pincement, double-clic et clavier.

## Configuration Next.js

- `next.config.ts` :
  - `output: "standalone"` (image Docker minimale)
  - `poweredByHeader: false`
  - `serverExternalPackages` : `@prisma/client`, `@prisma/adapter-pg`, `pg`, `ioredis`, `bcryptjs`
  - `cacheComponents: true`, `partialPrefetching: true`
  - en-têtes de sécurité + en-têtes `/sw.js` et `/manifest.webmanifest`
- `proxy.ts` : blocage des chemins scanners + `x-request-id`.
