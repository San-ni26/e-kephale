# 07 — Sécurité

Configuration de sécurité robuste, appliquée du navigateur jusqu'aux conteneurs.

## 1. En-têtes HTTP (`next.config.ts`)

Appliqués à toutes les routes (`source: "/(.*)"`) :

| En-tête | Valeur |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `worker-src 'self'`, `manifest-src 'self'`… |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` (production) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Permitted-Cross-Domain-Policies` | `none` |
| `X-DNS-Prefetch-Control` | `off` |
| `Permissions-Policy` | `camera=(), microphone=(self), geolocation=(self), payment=(), usb=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |

`poweredByHeader: false` supprime `X-Powered-By`.

### CSP : pourquoi pas de nonce ?

`cacheComponents: true` active le Partial Prerendering (PPR). Une CSP à base de nonce est **incompatible avec le PPR** (les scripts du shell statique n'ont pas de nonce). La CSP actuelle suit donc la recommandation Next.js sans nonce (`'unsafe-inline'` pour scripts et styles, sources restreintes à `'self'`, `'unsafe-eval'` uniquement en développement).

Évolutions possibles :

- Activer la CSP par hash avec **SRI expérimental** (`experimental.sri`) pour retrouver un `script-src 'self'` strict tout en gardant le rendu statique.
- Ou passer l'application en rendu dynamique avec nonce (`proxy.ts`) si le PPR n'est pas nécessaire.

La CSP autorise dans `connect-src` / `img-src` l'origine de `NEXT_PUBLIC_S3_ENDPOINT` (pour les URLs présignées S3), et en développement uniquement `ws:` et `http:` (HMR). Seule origine de tuiles cartographiques externe autorisée : `https://tile.openstreetmap.org` (`img-src`), utilisée temporairement pour le fond OpenStreetMap en attendant la finalisation du fond Mali auto-hébergé (données geoBoundaries CC BY 4.0 et routes/rues OpenStreetMap ODbL 1.0 conservées dans `lib/data/`). Les appels OSRM passent exclusivement par le proxy serveur (`GET /api/routing/route`), jamais directement depuis le navigateur. `media-src` autorise `blob:` pour l'aperçu local des vidéos avant upload.

### En-têtes service worker / manifeste

- `/sw.js` : `Cache-Control: no-cache, no-store, must-revalidate`, `Service-Worker-Allowed: /`.
- `/manifest.webmanifest` : `Content-Type: application/manifest+json`.

## 2. Durcissement des requêtes (`proxy.ts`)

- Bloque avec un `404` les chemins sondés par les scanners : `/.env`, `/.git`, `/.svn`, `/.aws`, `wp-admin`, `xmlrpc.php`, `phpmyadmin`, `vendor/phpunit`, `actuator`, `server-status`.
- Ajoute un `x-request-id` (UUID) à chaque requête et réponse pour la traçabilité.

> `proxy.ts` remplace `middleware.ts` (renommage officiel en Next.js 16, runtime Node.js par défaut).

## 3. Variables d'environnement (`lib/env.ts`)

- Validation stricte avec **Zod** au premier accès (lazy, pour ne pas casser le build).
- `DATABASE_URL` obligatoire.
- Types coercés et valeurs par défaut sûres.
- Aucun secret n'est préfixé `NEXT_PUBLIC_` (les variables publiques sont uniquement le nom de l'app, l'URL et l'endpoint S3).
- `.env` est ignoré par Git et par Docker (`.dockerignore`).

## 4. Authentification et sessions (`lib/security.ts`, `lib/auth.ts`)

- Mots de passe hachés avec **bcrypt** (12 rounds).
- Jetons de session aléatoires (32 octets, `base64url`) et stockés **hachés en SHA-256** en base (un vol de base ne donne pas de sessions valides).
- Cookie de session : `HttpOnly`, `Secure` (en production), `SameSite=Lax`, `Path=/`, expiration 7 jours.
- Vérification de l'expiration, de la révocation (`revokedAt`) et du statut actif de l'utilisateur.
- Fonctions de révocation unitaire ou globale (`revokeSession`, `revokeAllUserSessions`).
- Comparaison à temps constant (`timingSafeEqual`).

## 5. Rate limiting (`lib/rate-limit.ts`)

- Fenêtre glissante atomique en Redis via un script **Lua** (`ZREMRANGEBYSCORE` / `ZADD` / `ZCARD`).
- Clé par utilisateur ou IP, limites configurables.
- En cas d'indisponibilité de Redis : **fail-open** avec repli sur un compteur mémoire local par instance (pour ne pas provoquer de déni de service ni de latence) — à surveiller via `/api/health`.
- Appliqué à la route d'upload présigné (`20 req/min/utilisateur`), à la création de commande, aux changements de statut et au proxy de routage (`120 req/min/utilisateur`).

## 6. Uploads S3 sécurisés (`app/api/uploads/presign/route.ts`)

1. Session obligatoire (`getCurrentUser`) → `401` sinon.
2. Rate limiting par utilisateur → `429` + `Retry-After`.
3. Corps JSON validé par Zod (nom de fichier restreint, taille max 10 Mo).
4. Types MIME autorisés : `image/png`, `image/jpeg`, `image/webp`, `application/pdf`.
5. Clé d'objet générée côté serveur (`uploads/<userId>/<uuid>.<ext>`) — pas de traversal ni de collision.
6. URL présignée à courte durée (300 s), jamais de credentials S3 côté client.
7. Enregistrement en base + journal d'audit.
8. Bucket **privé** (aucun accès anonyme) et utilisateur MinIO limité au bucket.

## 7. Routage OSRM sécurisé (`GET /api/routing/route`)

1. Session obligatoire (`401` sinon).
2. Rate limiting par utilisateur (`120 req/min`).
3. Paramètres `fromLat`, `fromLon`, `toLat`, `toLon` validés par Zod (bornes WGS84).
4. Cache Redis par paire de coordonnées (TTL 1 h pour OSRM, 60 s pour un repli).
5. Appel serveur OSRM avec délai borné (`OSRM_TIMEOUT_MS`) et en-têtes fixes ; aucun accès direct navigateur → OSRM.
6. En cas d'échec ou de délai dépassé : repli en ligne directe (Haversine + vitesse estimée) marqué `source: "fallback"`.

## 8. Audit (`lib/audit.ts`)

- Table `audit_logs` : action, entité, identifiant, IP, user-agent, métadonnées JSON.
- Les erreurs d'écriture n'interrompent pas l'opération métier.

## 9. Sécurité Docker

Voir [06-docker.md](./06-docker.md) pour le détail. Points clés :

- Réseau `backend` interne (non exposé), seul Caddy publie 80/443.
- Aucun port de base de données / Redis / MinIO publié par défaut.
- Conteneurs non-root, `no-new-privileges`, `cap_drop: ALL`, capacités minimales.
- Système de fichiers racine en lecture seule pour l'application, `/tmp` en tmpfs.
- Limites CPU/mémoire/PID et rotation des logs.
- PostgreSQL : rôle applicatif non-superuser, `scram-sha-256`, `statement_timeout`.
- Redis : `requirepass`, commandes dangereuses désactivées, config générée à l'exécution avec permissions `600`.
- MinIO : bucket privé, utilisateur applicatif restreint, console désactivée, accès root non utilisé par l'app.
- Caddy : API admin désactivée, TLS automatique, HSTS.
- Healthchecks et ordre de démarrage maîtrisé (`migrate` puis `app` puis `caddy`).

## 10. Sécurité applicative (rappels)

- **Prisma** : requêtes paramétrées → protection contre l'injection SQL.
- **Zod** : valider toutes les entrées (corps de requête, paramètres, variables d'environnement).
- **Server-only** : `lib/env.ts`, `lib/prisma.ts`, etc. importent `server-only` pour empêcher leur inclusion dans le bundle client.
- **Couche d'accès aux données** : centraliser les requêtes et ne retourner que les champs nécessaires (éviter de renvoyer `passwordHash`).
- **Commandes et livraison** (`app/api/orders/`, `app/api/commerce/`, `app/api/delivery/`) :
  - Session obligatoire sur toutes les routes ; un client ne voit que ses commandes, une boutique que les commandes/ produits/ livreurs de ses propres commerces.
  - Machine à états serveur (`POST /api/orders/[id]/status`) : seules les transitions autorisées passent (`PENDING` → `ACCEPTED` → `AT_BUSINESS` → `IN_TRANSIT` → `ARRIVED` → `DELIVERED` → `COMPLETED`), avec mise à jour conditionnelle (`updateMany` sur le statut attendu et le livreur assigné) pour empêcher les doubles prises ou les courses entre requêtes ; actions livreur (`accept`, `at_business`, `arrive`, `deliver`, `release`) réservées au livreur assigné, `pickup` (remise du colis) réservé à la **boutique propriétaire**, `complete` réservé au client.
  - Un livreur rattaché à des boutiques ne voit que les commandes de ses boutiques ; un livreur indépendant voit les commandes `PENDING` de la plateforme (hors commandes personnelles).
  - Prix, disponibilité, appartenance des produits à une même boutique, distance et frais **recalculés côté serveur** à partir de la base ; le montant manuel de livraison est validé par Zod.
  - Partage de position (`PATCH /api/orders/[id]/location`) limité au livreur assigné et aux statuts actifs (`ACCEPTED`, `AT_BUSINESS`, `IN_TRANSIT`, `ARRIVED`), coordonnées validées ; le client ne peut clôturer qu'une commande `DELIVERED`.
  - Proxy de routage (`GET /api/routing/route`) authentifié, paramètres validés par Zod, rate limiting, cache Redis, délai borné (`OSRM_TIMEOUT_MS`), repli en ligne directe ; le navigateur ne contacte jamais OSRM directement.
  - Flux temps réel (`GET /api/realtime`) : authentification obligatoire, abonnement strictement limité au canal de l'utilisateur, aux commerces qu'il possède, au canal catalogue (signaux génériques) et au canal livreur s'il est actif ; les messages ne transportent que des signaux d'invalidation sans données métier ; abonnement Redis libéré à la déconnexion.
  - Rate limiting Redis sur la création de commande et les changements de statut ; audit de chaque transition.
  - **Visuels produits** (`POST/DELETE /api/products/[id]/images[...]`) : réservés au propriétaire de la boutique, rate limiting, 4 images max de 5 Mo, types JPEG/PNG/WebP contrôlés par **magic bytes**, stockage S3 privé `products/<userId>/<uuid>.<ext>` ; lecture via `GET /api/products/[id]/images/[index]` authentifiée (pas d'objet public), suppression du produit et des objets S3 associés, audit des ajouts/retraits.
  - **Pièces jointes de messagerie** (`POST /api/conversations/[id]/media`, `GET /api/messages/[id]/media`) : envoi réservé aux participants de la conversation, rate limiting (60/10 min), validation par **magic bytes** (photos JPEG/PNG/WebP 5 Mo max, vidéos MP4/MOV/WebM 30 Mo max, audio WebM/OGG/MP4/MP3/WAV 10 Mo max), noms de fichiers non utilisés pour la clé, stockage S3 privé `messages/<conversationId>/<userId>/<uuid>.<ext>`, lecture authentifiée réservée aux participants avec `X-Content-Type-Options: nosniff`, `Content-Disposition: inline` et support `Range`, journal d'audit. Le micro (`getUserMedia`) n'est autorisé que pour l'origine de l'application (`microphone=(self)`), et uniquement le temps de l'enregistrement vocal.
  - Panier stocké uniquement dans le `localStorage` du navigateur (aucun prix ou total client n'est digne de confiance sans recalcul serveur).
- **PWA** : le service worker ne met jamais en cache les réponses API/auth.

## 11. Checklist avant mise en production

- [ ] Remplacer tous les `CHANGE_ME` dans `.env` par des secrets forts (`openssl rand -hex 32`).
- [ ] `SESSION_SECRET` ≥ 32 octets aléatoires.
- [ ] Définir `APP_DOMAIN` et `APP_URL` sur le domaine réel HTTPS.
- [ ] Vérifier que `docker-compose.dev.yml` n'est pas utilisé.
- [ ] Épinger les images Docker (`minio`, `mc`, `caddy`, etc.).
- [ ] Vérifier que seuls les ports 80/443 sont exposés (`docker compose ps`).
- [ ] Mettre en place des sauvegardes chiffrées de `postgres_data` et `minio_data` (`npm run backup`, voir [`11-production.md`](./11-production.md)).
- [ ] Tester une restauration complète (`npm run restore -- backups/<horodatage>`).
- [ ] Vérifier l'environnement avec `npm run check:prod` et le service avec `npm run smoke`.
- [ ] Configurer la supervision de `/api/health`, des logs JSON Caddy et des alertes.
- [ ] Vérifier que `ALLOW_PRODUCTION_SEED` n'est pas activé et qu'aucun compte de démonstration n'existe en base.
- [ ] Ajouter une politique CSP plus stricte si le PPR est désactivé (nonce) ou activer SRI.
- [ ] Héberger une instance OSRM dédiée (ou vérifier les conditions d'usage d'OSRM public) et configurer `OSRM_BASE_URL`.
- [ ] Mettre en place une rotation des secrets et un scan de vulnérabilités (`npm audit`, scan d'images).
- [ ] Restreindre l'accès SSH au serveur et activer le pare-feu.
- [ ] Mettre en place une politique de mot de passe et une authentification à deux facteurs pour les comptes sensibles.
- [ ] Ajouter des tests automatisés (unitaires, intégration, E2E).

## Signaler une vulnérabilité

Ne pas ouvrir d'issue publique. Contactez l'équipe e-Kephale en privé avec les détails et un scénario de reproduction.
