# 04 — Base de données et Prisma

## Version et générateur

- **Prisma** : 7.10.1 (`prisma` + `@prisma/client`)
- **Générateur** : `prisma-client` (nouveau générateur Prisma 7)
- **Sortie** : `lib/generated/prisma` (ignoré par Git et ESLint)
- **Adaptateur** : `@prisma/adapter-pg` + `pg`
- **Configuration** : `prisma7.config.ts`

```ts
// prisma7.config.ts
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env["DATABASE_URL"] },
});
```

## Schéma (`prisma/schema.prisma`)

| Modèle | Champs principaux | Rôle |
| --- | --- | --- |
| `User` | `id`, `email`, `passwordHash`, `role`, `isActive` | Utilisateurs |
| `Session` | `tokenHash`, `userId`, `expiresAt`, `revokedAt` | Sessions serveur (jetons hachés) |
| `Upload` | `bucket`, `objectKey`, `mimeType`, `size`, `userId` | Métadonnées des fichiers S3 |
| `AuditLog` | `action`, `entity`, `entityId`, `ipAddress`, `metadata` | Journal d'audit |

Enum : `Role` (`USER`, `ADMIN`).

## Client Prisma (`lib/prisma.ts`)

Le client utilise l'adaptateur PostgreSQL et un singleton paresseux (proxy) pour ne pas se connecter pendant le build :

```ts
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

const adapter = new PrismaPg({ connectionString: DATABASE_URL });
const client = new PrismaClient({ adapter });
```

Utilisation dans le code serveur :

```ts
import { prisma } from "@/lib/prisma";

const users = await prisma.user.findMany();
```

> `lib/prisma.ts` importe `server-only` : il ne peut pas être utilisé dans un composant client.

## Migrations

Une migration initiale est versionnée, suivie des migrations métier (reels/commerces/messagerie, commerce/livraison, statut `AT_BUSINESS`, visuels produits, pièces jointes de messagerie, visuels de boutique) :

```
prisma/migrations/0000_init/migration.sql
prisma/migrations/0001_reels_businesses_messaging/migration.sql
prisma/migrations/0002_commerce_livraison/migration.sql
prisma/migrations/0003_order_at_business/migration.sql
prisma/migrations/0004_product_images/migration.sql
prisma/migrations/0005_message_media/migration.sql
prisma/migrations/0006_business_images/migration.sql
```

### Développement

```bash
npx prisma migrate dev --name <description>
npx prisma generate
```

`migrate dev` nécessite une base accessible via `DATABASE_URL`.

### Production / Docker

Le service `migrate` exécute automatiquement :

```bash
npx prisma migrate deploy
```

### Créer une migration sans base (SQL)

```bash
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script
```

## Initialisation PostgreSQL (Docker)

`docker/postgres/init.sh` crée au premier démarrage :

- un rôle applicatif `POSTGRES_APP_USER` **non-superuser** (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`) ;
- le transfert de propriété de la base à ce rôle ;
- la révocation des privilèges par défaut sur le schéma `public` au profit de `PUBLIC` ;
- des délais d'expiration (`statement_timeout`, `idle_in_transaction_session_timeout`).

L'application et Prisma se connectent avec ce rôle applicatif, jamais avec le rôle admin.

## Commandes

| Commande | Usage |
| --- | --- |
| `npx prisma generate` | Régénère le client après modification du schéma |
| `npx prisma migrate dev --name ...` | Développement |
| `npx prisma migrate deploy` | Production / CI / Docker |
| `npx prisma studio` | Interface d'administration |
| `npx prisma validate` | Valide le schéma |
| `npx prisma format` | Formate le schéma |

## Bonnes pratiques

- Toujours utiliser le client Prisma (requêtes paramétrées) — protection contre l'injection SQL.
- Ne jamais exposer `passwordHash` ou des jetons : sélectionner les champs nécessaires (DTO).
- Les jetons de session sont stockés **hachés** (`lib/auth.ts`), jamais en clair.
- Utiliser `@@index` pour les colonnes filtrées fréquemment.
- Sauvegarder régulièrement le volume `postgres_data` (`pg_dump`).
