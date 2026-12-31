# 02 — Installation et démarrage

## Prérequis

- Node.js 24+ et npm 11+
- Docker 28+ avec Docker Compose v2
- (Optionnel) `openssl` pour générer des secrets

## 1. Variables d'environnement

Copiez le fichier d'exemple puis remplacez toutes les valeurs `CHANGE_ME` :

```bash
cp .env.example .env
```

Générez des secrets solides (sans caractères spéciaux) :

```bash
openssl rand -hex 32
```

Variables principales :

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Chaîne de connexion PostgreSQL (utilisée par Prisma) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` | Rôle admin PostgreSQL (initialisation uniquement) |
| `POSTGRES_APP_USER` / `POSTGRES_APP_PASSWORD` | Rôle applicatif non-superuser utilisé par Prisma |
| `REDIS_PASSWORD` | Mot de passe Redis |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | Identifiants admin MinIO |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Utilisateur applicatif MinIO à privilèges limités |
| `S3_ENDPOINT` / `S3_BUCKET` / `S3_REGION` | Configuration S3 côté serveur |
| `NEXT_PUBLIC_S3_ENDPOINT` | Endpoint S3 exposé au navigateur (CSP + URLs présignées) |
| `SESSION_SECRET` | Secret de session (32+ caractères) |
| `APP_DOMAIN` | Domaine servi par Caddy (défaut : `localhost`) |
| `OSRM_BASE_URL` | URL du serveur OSRM pour l'itinéraire routier (défaut : `https://router.project-osrm.org`) |
| `OSRM_TIMEOUT_MS` | Délai maximal d'appel OSRM en millisecondes (défaut : `5000`) |

> Ne commitez jamais `.env`. Il est ignoré par Git et par Docker.

## 2. Démarrage en développement (app sur l'hôte + infra Docker)

Lancez uniquement les services d'infrastructure, avec leurs ports publiés sur `127.0.0.1` :

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d \
  postgres redis minio minio-init
```

Puis, sur l'hôte :

```bash
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

L'application est disponible sur **http://localhost:3000**.

> `docker-compose.dev.yml` publie PostgreSQL (5432), Redis (6379), MinIO (9000) et sa console (9001) uniquement sur la boucle locale. Il ajoute aussi un réseau `dev` non interne : Docker Desktop ne publie pas les ports d'un conteneur rattaché uniquement à un réseau interne (`backend`), même avec `ports:` déclaré. Ne l'utilisez jamais en production.
>
> Si `npm run dev` affiche `ECONNREFUSED` (Prisma) ou `[rate-limit] Redis unavailable`, vérifiez que les ports répondent :
>
> ```bash
> nc -vz 127.0.0.1 5432 && nc -vz 127.0.0.1 6379
> docker compose -f docker-compose.yml -f docker-compose.dev.yml ps
> ```
>
> Relancez la commande `up -d` ci-dessus (avec l'override dev) : un `docker compose up -d` sans override recrée les conteneurs sans ports publiés.

## 3. Démarrage complet avec Docker

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f app
```

- L'application est servie par **Caddy** sur `https://localhost` (certificat interne) et redirige HTTP vers HTTPS.
- Le service `migrate` applique les migrations Prisma avant le démarrage de l'app.
- `minio-init` crée le bucket privé et l'utilisateur applicatif.

Pour accepter le certificat local de Caddy :

```bash
docker compose exec caddy caddy trust
```

## 4. Données de démonstration (développement uniquement)

Pour charger le jeu de démonstration (4 comptes, 8 commerces à Bamako, 6 reels, conversations, 2 commandes `EK-SEED01`/`EK-SEED02`) :

```bash
# Base accessible depuis l'hôte (DATABASE_URL dans .env)
npm run db:seed

# Ou avec Docker, après les migrations
docker compose --profile tools run --rm seed
```

Comptes créés (mot de passe commun `Demo1234!`) :

| E-mail | Téléphone |
| --- | --- |
| `demo@ekephale.app` | `+22370000001` |
| `awa@ekephale.app` | `+22370000002` |
| `kevin@ekephale.app` | `+22370000003` |
| `lea@ekephale.app` | `+22370000004` |

> À la connexion, saisissez **soit l'e-mail, soit le numéro de téléphone**, avec le mot de passe. Le script est idempotent ; ne l'exécutez jamais en production. Voir [`docs/10-fonctionnalites.md`](./10-fonctionnalites.md#8-données-de-démonstration-développement-uniquement).

## 5. Vérifier la santé des services

```bash
curl -k https://localhost/api/health
```

Réponse attendue :

```json
{
  "status": "ok",
  "services": { "database": true, "redis": true, "s3": true },
  "timestamp": "2026-..."
}
```

## 5. Scripts npm utiles

| Commande | Description |
| --- | --- |
| `npm run dev` | Serveur de développement Next.js |
| `npm run build` | Build de production (standalone) |
| `npm run start` | Démarre le build de production |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification TypeScript |
| `npm run db:generate` | Génère le client Prisma |
| `npm run db:migrate` | Crée/applique une migration en développement |
| `npm run db:deploy` | Applique les migrations en production |
| `npm run db:seed` | Charge les données de démonstration (développement uniquement) |
| `npm run db:studio` | Ouvre Prisma Studio |
| `npm run docker:up` / `docker:down` / `docker:logs` | Raccourcis Docker Compose |

## 6. Arrêt

```bash
docker compose down
```

Pour supprimer aussi les volumes de données (destructif) :

```bash
docker compose down -v
```
