# 06 — Docker

## Services

| Service | Image / build | Réseau(x) | Ports publiés | Rôle |
| --- | --- | --- | --- | --- |
| `caddy` | `caddy:2.8-alpine` (digest épinglé) | `edge` | `80`, `443` | Reverse proxy + TLS automatique |
| `app` | `Dockerfile` (`runner`) | `edge`, `backend` | aucun (`expose: 3000`) | Application Next.js standalone |
| `migrate` | `Dockerfile` (`migrator`) | `backend` | aucun | `prisma migrate deploy` (one-shot) |
| `postgres` | `postgres:17-alpine` (digest épinglé) | `backend` | aucun | Base de données |
| `redis` | `docker/redis/Dockerfile` (base `redis:7-alpine` épinglée) | `backend` | aucun | Cache + rate limiting |
| `minio` | `minio/minio` (digest épinglé, `RELEASE.2025-09-07T16-13-09Z`) | `backend` | aucun | Stockage objet S3 |
| `minio-init` | `minio/mc` (digest épinglé, `RELEASE.2025-08-13T08-35-41Z`) | `backend` | aucun | Crée bucket privé + utilisateur applicatif (one-shot) |

## Réseaux

- **`edge`** (bridge) : Caddy ↔ app uniquement.
- **`backend`** (`internal: true`) : app, migrate, postgres, redis, minio, minio-init. Aucun accès sortant direct vers Internet ; les services ne sont pas joignables de l'extérieur.

Seul Caddy publie des ports sur l'hôte.

## Volumes

| Volume | Monté sur | Contenu |
| --- | --- | --- |
| `caddy_data` | `/data` (Caddy) | Certificats TLS |
| `caddy_config` | `/config` (Caddy) | Configuration Caddy |
| `postgres_data` | `/var/lib/postgresql/data` | Données PostgreSQL |
| `redis_data` | `/data` (Redis) | AOF Redis |
| `minio_data` | `/data` (MinIO) | Objets S3 |
| `app_cache` | `/app/.next/cache` | Cache Next.js (système de fichiers racine en lecture seule) |

## Dockerfile (multi-stage)

1. **`deps`** : `npm ci` avec toutes les dépendances.
2. **`builder`** : `prisma generate` + `next build` (sortie `standalone`).
3. **`migrator`** : image légère avec la CLI Prisma et les migrations.
4. **`runner`** : image finale minimale (`node:24-alpine`), utilisateur non-root `nextjs` (uid 1001), `node server.js`.

## Durcissement appliqué

- `security_opt: no-new-privileges:true` sur tous les services.
- `cap_drop: ALL` par défaut ; capacités ajoutées au strict nécessaire :
  - `caddy` : `NET_BIND_SERVICE`
  - `postgres` : `CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETGID`, `SETUID`
- Conteneurs non-root : `nextjs` (app), `redis` (Redis), utilisateur applicatif MinIO.
- `read_only: true` + `tmpfs: /tmp` + volume de cache pour l'application.
- Limites CPU / mémoire / PID (`deploy.resources.limits`).
- Rotation des logs (`json-file`, 10 Mo × 3).
- `minio-init` et `migrate` en `restart: "no"` (tâches one-shot).
- `init: true` sur l'application (gestion propre des signaux).
- Healthchecks sur tous les services longs.
- Démarrage ordonné via `depends_on` + `condition`.
- Caddy : API d'administration désactivée (`admin off`), en-têtes `Server` / `X-Powered-By` supprimés.
- Redis : génération du fichier de config à l'exécution (mot de passe absent de l'image et de la ligne de commande), `rename-command` pour `FLUSHALL`, `FLUSHDB`, `DEBUG`, `CONFIG`, `KEYS`.
- PostgreSQL : `scram-sha-256`, rôle applicatif non-superuser.
- MinIO : bucket privé, utilisateur applicatif limité au bucket, console web désactivée par défaut (`MINIO_BROWSER=off`).

## Commandes utiles

```bash
# Construire et démarrer
docker compose up -d --build

# État et santé
docker compose ps
docker compose logs -f app

# Migrations manuelles
docker compose run --rm migrate

# Accéder à PostgreSQL
docker compose exec postgres psql -U ekephale_admin -d ekephale

# Accéder à Redis (avec mot de passe)
docker compose exec redis sh -c 'redis-cli -a "$REDIS_PASSWORD" ping'

# Vérifier le bucket MinIO
docker compose run --rm minio-init

# Tout arrêter (conserve les volumes)
docker compose down

# Tout arrêter et supprimer les données (DESTRUCTIF)
docker compose down -v
```

## Mode développement (ports sur 127.0.0.1)

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d \
  postgres redis minio minio-init
```

Expose :

- PostgreSQL : `127.0.0.1:5432`
- Redis : `127.0.0.1:6379`
- MinIO API : `127.0.0.1:9000`
- Console MinIO : `127.0.0.1:9001` (activée par l'override)

## Production — remarques

- Remplacez `APP_DOMAIN` par votre domaine réel pour que Caddy obtienne un certificat Let's Encrypt.
- Les images de base sont déjà épinglées par digest dans `Dockerfile`, `docker/redis/Dockerfile` et `docker-compose.yml` ; mettez-les à jour régulièrement (Dependabot ou `docker buildx imagetools inspect`).
- Sauvegardez `postgres_data` et `minio_data` avec les scripts dédiés : `npm run backup` puis copie chiffrée hors serveur ; restauration via `npm run restore -- backups/<horodatage>` (voir [`11-production.md`](./11-production.md)).
- Contrôlez l'environnement avant déploiement avec `npm run check:prod`, puis vérifiez le service avec `npm run smoke`.
- Caddy journalise les accès en JSON sur `stdout` et limite le corps des requêtes à 35 Mo (reels jusqu'à 30 Mo).
- Placez éventuellement un pare-feu/WAF devant Caddy (ports 80/443 uniquement).
- N'utilisez jamais `docker-compose.dev.yml` en production.
- Le seed de démonstration est refusé lorsque `NODE_ENV=production` (sauf `ALLOW_PRODUCTION_SEED=true`, déconseillé).
