# 09 — Dépannage

## Docker

### `docker compose up` échoue sur une variable manquante

Le compose utilise des variables obligatoires (`${VAR:?set VAR}`). Vérifiez que `.env` existe et définit :

`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_APP_USER`, `POSTGRES_APP_PASSWORD`, `REDIS_PASSWORD`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `SESSION_SECRET`.

### Le healthcheck MinIO échoue

MinIO est testé via `curl -fsS http://127.0.0.1:9000/minio/health/live`. Si l'image ne fournit pas `curl`, remplacez le test par un `mc ready` ou utilisez une image MinIO épinglée qui l'inclut. Vérifiez aussi les logs :

```bash
docker compose logs minio
```

### L'application redémarre en boucle

```bash
docker compose logs app
docker compose logs migrate
```

Causes fréquentes :

- `migrate` a échoué (mauvais `DATABASE_URL`, rôle applicatif non créé) ;
- `minio-init` a échoué (identifiants MinIO incorrects) ;
- Redis refuse la connexion (mot de passe différent entre `.env` et le service).

### `read_only` + permission denied

L'application tourne avec un système de fichiers racine en lecture seule. Seuls `/tmp` (tmpfs) et `/app/.next/cache` (volume) sont inscriptibles. Si vous ajoutez un composant qui écrit ailleurs, montez un volume ou un tmpfs dédié.

### Conflit de ports 80/443

Libérez les ports ou modifiez la section `ports` de `caddy` dans `docker-compose.yml`.

## Prisma

### `prisma generate` ne trouve pas le client

Le client est généré dans `lib/generated/prisma` (ignoré par Git). Lancez :

```bash
npx prisma generate
```

### `migrate dev` ne se connecte pas

Vérifiez `DATABASE_URL`. En développement avec Docker :

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres
```

Puis utilisez `localhost:5432` dans `DATABASE_URL`.

### `ECONNREFUSED` sur `localhost:5432` / `localhost:6379` en développement

Le serveur `npm run dev` tourne sur l'hôte et lit `DATABASE_URL` / `REDIS_HOST` depuis `.env` (`localhost`). Les conteneurs doivent donc publier leurs ports **et** être rattachés au réseau `dev` fourni par `docker-compose.dev.yml` (Docker Desktop ne publie pas les ports d'un conteneur limité au réseau `backend` interne). Utilisez toujours l'override dev :

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d \
  postgres redis minio minio-init
docker compose -f docker-compose.yml -f docker-compose.dev.yml ps
nc -vz 127.0.0.1 5432 && nc -vz 127.0.0.1 6379
```

> Un `docker compose up -d` **sans** `-f docker-compose.dev.yml` recrée les conteneurs sans ports publiés : relancez la commande avec l'override.

### Erreur de permission lors des migrations

L'application doit utiliser le rôle applicatif (`POSTGRES_APP_USER`), propriétaire de la base. Si vous avez changé les identifiants après la première initialisation, les scripts d'init ne sont plus rejoués (volume existant). Réinitialisez le volume en développement uniquement :

```bash
docker compose down -v   # DESTRUCTIF
```

## Redis

### `NOAUTH Authentication required` / `WRONGPASS`

Le mot de passe de `REDIS_PASSWORD` doit être identique côté service Redis et côté application. Le client lit `REDIS_PASSWORD`.

### Redis indisponible / repli rate limiting mémoire

Le client Redis (`lib/redis.ts`) n'accumule plus les commandes hors ligne (`enableOfflineQueue: false`, timeout de connexion 2 s, backoff plafonné à 30 s) : quand Redis est absent, les commandes échouent immédiatement au lieu de retarder les requêtes (connexion, SSE, cache d'itinéraire). Le rate limiter bascule aussitôt sur un compteur **mémoire local** (`lib/rate-limit.ts`) : les tentatives de connexion restent limitées par instance et les réponses ne subissent plus plusieurs secondes de latence. Le flux `/api/realtime` répond `unavailable` sans attendre, `/api/health` signale `redis: false` rapidement et le client espace ses tentatives SSE (60 s). Vérifiez que Redis est démarré avec l'override dev et que le port répond :

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml ps redis
nc -vz 127.0.0.1 6379
curl -s http://localhost:3000/api/health
```

Le client Redis se reconnecte automatiquement dès que le service redevient joignable ; `REDIS_PASSWORD` doit correspondre à celui du service.

### Redis absent en production (Render)

Sur Render, créez une instance **Render Key Value** et renseignez son URL dans `REDIS_URL` (TLS si fourni). Sans `REDIS_URL`, `/api/health` reste `degraded` (`redis: false`) et le temps réel SSE répond `unavailable` (repli polling) ; l'application reste utilisable et réactive grâce à l'échec immédiat et au rate limiting mémoire.

## S3 / MinIO

### Les URLs présignées ne fonctionnent pas depuis le navigateur

- `NEXT_PUBLIC_S3_ENDPOINT` doit être l'URL **accessible depuis le navigateur** (pas `http://minio:9000`).
- La CSP autorise cette origine dans `connect-src` et `img-src`. Après modification de `NEXT_PUBLIC_S3_ENDPOINT`, **reconstruisez** l'image (valeur intégrée au build) :

```bash
docker compose build --no-cache app
```

- En local, le bucket est privé : utilisez les URLs présignées (pas d'URL publique directe).

### `AccessDenied` sur `HeadBucket`

Vérifiez que l'utilisateur applicatif (`S3_ACCESS_KEY_ID`) a bien la politique `ekephale-app` attachée (logs de `minio-init`) et que `S3_BUCKET` correspond au bucket créé.

## Next.js

### `Next.js encountered the unstable value new Date() while prerendering`

Avec `cacheComponents`, les valeurs non déterministes (`new Date()`, `Math.random()`, `crypto.randomUUID()`) ne doivent pas être lues pendant le prérendu. Solutions :

- utiliser une valeur statique ;
- ou `await io()` depuis `next/cache` dans un composant enveloppé de `<Suspense>` ;
- ou déplacer la lecture dans un composant client.

### Une route API s'exécute pendant le build

Avec `cacheComponents`, les routes `GET` peuvent être prérendues. Ajoutez `await connection()` (depuis `next/server`) au début du handler si la route doit s'exécuter à chaque requête (comme `/api/health`).

### Un écran réaffiche « Chargement… » au retour alors que des données étaient déjà chargées

Vérifiez que l'écran utilise `useCachedQuery` (ou `readCache`/`revalidateCache` de `lib/client-cache.ts`) avec une clé stable (`feed:<userId>`, `profile:<userId>`, `businesses:<userId>`, `conversation:<id>`…). Le cache est en mémoire d'onglet : il est normal qu'un **rechargement complet** de la page reparte d'un premier chargement. Ouvrez l'onglet Réseau pour confirmer qu'une revalidation renvoie bien `304 Not Modified` et qu'aucun spinner n'est affiché quand le cache est encore frais (`staleMs`). Après une mutation locale, l'ETag est invalidé et la revalidation suivante répond `200` (comportement attendu).

### La vidéo du fil continue alors que j'ai quitté l'accueil

`ReelSlide` met la vidéo en pause dans les nettoyages d'effets (changement de reel actif, masquage par React Activity, visibilité de l'onglet) et `AppShell` met en pause tous les `<video>` dès que le chemin n'est plus `/`. Vérifiez qu'aucun autre composant n'utilise une balise `<video>` sans cleanup, et testez avec le mode production (`npm run build && npm run start`) car le service worker et React Activity peuvent différer du mode développement.

### Le service worker ne s'enregistre pas en développement

C'est voulu : `components/pwa-register.tsx` n'enregistre le SW qu'en production (`NODE_ENV === "production"`). Testez avec `npm run build && npm run start` ou via Docker.

### La CSP bloque un script ou une ressource

Vérifiez la console du navigateur. La CSP est définie dans `next.config.ts`. Pour un domaine externe, ajoutez-le explicitement (évitez d'élargir à `*`). Pour les uploads S3, voir la section S3 ci-dessus.

## Lint / TypeScript

```bash
npm run lint
npm run typecheck
```

Le dossier `lib/generated` est ignoré par ESLint. Après un `prisma generate`, relancez TypeScript si nécessaire.

## npm audit

`npm audit` peut signaler des vulnérabilités dans les dépendances de développement (souvent transitives). Évaluez-les et mettez à jour régulièrement :

```bash
npm audit
npm outdated
```

Évitez `npm audit fix --force` sans revue : cela peut introduire des changements majeurs.
