# 11 — Mise en production et exploitation

Cette fiche décrit les prérequis et procédures pour exploiter e-Kephale en production et préparer la montée en charge. La sécurité applicative détaillée est dans [`07-securite.md`](./07-securite.md), l'infrastructure Docker dans [`06-docker.md`](./06-docker.md).

## 1. Architecture cible

### Niveau 1 — Production contrôlée (un serveur)

Convient à un lancement pilote (une ville, un nombre limité de boutiques et de livreurs) :

- un serveur Linux dédié (2–4 vCPU, 4–8 Go RAM minimum) avec Docker Compose ;
- Caddy en entrée (ports 80/443 uniquement), TLS automatique ;
- PostgreSQL, Redis et MinIO sur le même hôte, volumes sauvegardés ;
- sauvegardes hors serveur testées, supervision de `/api/health`, accès SSH restreint, pare-feu.

### Niveau 2 — Montée en charge

- **Application sans état** : plusieurs réplicas Next.js derrière un load balancer (Caddy, Traefik ou LB cloud). Aucune donnée ne doit vivre sur le disque local du conteneur.
- **PostgreSQL managé** ou cluster avec sauvegardes automatiques + PITR, réplica de lecture si besoin, pooler (PgBouncer) devant la base.
- **Redis managé** avec persistance et mémoire dimensionnée (le cache et le rate limiting doivent survivre aux redémarrages).
- **S3/MinIO externalisé** (versioning, lifecycle, chiffrement) ; idéalement **CDN** devant les images produits, ou service d'images dédié, car aujourd'hui l'API Next.js streame les objets S3.
- **OSRM dédié** (extrait Mali/Afrique de l'Ouest, mises à jour périodiques) via `OSRM_BASE_URL`.
- **Tuiles de carte** : ne pas dépendre de `tile.openstreetmap.org` à grande échelle (politique d'usage et absence de SLA). Finaliser le fond Mali local ou héberger un serveur de tuiles (Protomaps/TileServer) derrière un CDN.
- **Temps réel** : les commandes, l'espace livreur, la messagerie, le tableau de bord boutique, la vitrine et la fiche produit utilisent **SSE** (`GET /api/realtime`) avec Redis Pub/Sub (signaux d'invalidation ciblés, aucun contenu sensible) et un polling de repli 15–30 s. Le canal `rt:catalog` diffuse les changements de catalogue à tous les comptes connectés : surveiller sa fréquence si le catalogue devient très dynamique. Pour un très fort trafic : dimensionner les connexions SSE simultanées (proxy/load balancer, timeouts), surveiller le nombre de clients Redis abonnés et envisager un fan-out dédié ou WebSocket si des échanges bidirectionnels deviennent nécessaires.
- **Médias** : vérifier la charge réseau/S3 et ajouter du cache/CDN ; les reels acceptent jusqu'à 30 Mo.
- **Cache applicatif** : les réponses JSON de lecture portent un `ETag` (`304 Not Modified`) et les écrans conservent leur dernière donnée en mémoire d'onglet (stale-while-revalidate) : les retours de navigation ne redemandent plus le corps des ressources inchangées. Les images versionnées (`?v=`) et les vidéos de reels sont mises en cache longtemps par le navigateur ; le service worker continue de ne jamais mettre en cache les `/api/`.

### Hébergement managé (Render)

Configuration type vérifiée pour `https://e-kephale.onrender.com` :

- **PostgreSQL Render** : `DATABASE_URL` avec `sslmode=verify-full` ; appliquer les migrations avec `npx prisma migrate deploy` avant le déploiement. Ne jamais lancer le seed en production (`ALLOW_PRODUCTION_SEED=false`).
- **Cloudflare R2** : `S3_ENDPOINT` / `S3_BUCKET` / `S3_REGION` / clés d'accès côté serveur, et `NEXT_PUBLIC_S3_ENDPOINT` (URL publique du endpoint R2, intégrée à la CSP **au moment du build**). Définir aussi `NEXT_PUBLIC_APP_URL=https://e-kephale.onrender.com`.
- **Redis Render** : créer une instance **Render Key Value** et renseigner `REDIS_URL`. Sans elle, `/api/health` reste `degraded` (`redis: false`), le SSE répond `unavailable` (repli polling) et le rate limiting utilise un compteur mémoire par instance.
- **Build** : `npm ci && npx prisma generate && npm run build` (les variables `NEXT_PUBLIC_*` doivent être présentes au build) ; healthcheck sur `/api/health`.
- Vérifier après déploiement : `curl -s https://e-kephale.onrender.com/api/health` doit renvoyer `status: "ok"` avec `database`, `redis` et `s3` à `true`.

> Les sessions sont stockées en base (`sessions`), donc révocables ; l'application peut donc être répliquée sans sticky sessions.

## 2. Variables d'environnement et secrets

1. Copier `.env.example` vers `.env` (jamais commité).
2. Générer chaque secret avec `openssl rand -base64 32` ou `openssl rand -hex 32`.
3. Vérifier le fichier avant déploiement :

```bash
chmod 600 .env
npm run check:prod
```

Le script `scripts/check-production-env.sh` refuse les valeurs `CHANGE_ME`, un `NODE_ENV` non-production, un `APP_DOMAIN` localhost, un `APP_URL` non HTTPS et les secrets trop courts. Il signale aussi l'OSRM public ou un seed de démonstration autorisé.

Points d'attention :

- `ALLOW_PRODUCTION_SEED` doit rester `false` : le seed crée des comptes de démonstration au mot de passe connu et refuse de s'exécuter si `NODE_ENV=production` (sauf dérogation explicite).
- En production, placer les secrets dans un coffre ou dans des variables d'environnement injectées par l'orchestrateur/plateforme ; ne pas les laisser dans un `.env` lisible par tous.
- `docker-compose.dev.yml` ne doit jamais être utilisé en production (ports de datastores exposés sur la boucle locale).

## 3. Sauvegardes et restauration

### Sauvegarde

```bash
npm run backup          # ou ./scripts/backup.sh
```

Le script produit `backups/<horodatage>/` (permissions `600`/`700`) avec :

- `postgres.dump` : archive `pg_dump -Fc` du rôle applicatif, vérifiée par `pg_restore --list` ;
- `minio/<bucket>/` : copie complète du bucket privé ;
- `SHA256SUMS` : empreintes de tous les fichiers ;
- `manifest.txt` : date, taille, commit éventuel.

Variables utiles :

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `BACKUP_ROOT` | `./backups` | Dossier racine (ignoré par git et Docker) |
| `BACKUP_RETENTION_DAYS` | `14` | Purge automatique des sauvegardes plus anciennes |

Planification type (cron, tous les jours à 02:00) :

```cron
0 2 * * * cd /opt/e-kephale && ./scripts/backup.sh >> /var/log/ekephale-backup.log 2>&1
```

Exigences :

- copier les sauvegardes **hors du serveur** (rsync/rclone vers un stockage chiffré) ;
- chiffrer au repos (chiffrement du volume cible, `age`/GPG, ou outil type restic) ;
- vérifier régulièrement qu'une restauration fonctionne (au moins une fois par trimestre) ;
- définir RPO/RTO (ex. RPO 24 h, RTO 2 h en niveau 1) ;
- Redis n'est pas une source de vérité (cache/rate limiting) : sa perte est acceptable, sa persistance AOF reste activée.

### Restauration

```bash
npm run restore -- backups/20260101T020000Z --yes
```

Le script vérifie les empreintes, arrête l'application, restaure PostgreSQL en transaction unique, remet le bucket S3 dans l'état de la sauvegarde, puis redémarre l'application. Sans `--yes`, une confirmation interactive est demandée.

Après restauration :

```bash
npm run smoke
```

## 4. Supervision et alertes

- **Santé** : `GET /api/health` vérifie PostgreSQL, Redis et S3 ; renvoie `200` (`status: ok`) ou `503` (`degraded`). Le healthcheck Docker de l'application l'utilise.
- **Logs** : le journal d'accès Caddy est émis en JSON sur `stdout` (en-têtes sensibles caviardés par défaut par Caddy) ; les logs applicatifs sont sur `stdout` avec rotation Docker (10 Mo × 3). Collecter vers un système centralisé (Loki, journald, service cloud) et définir une rétention.
- **Erreurs** : brancher un collecteur (Sentry/GlitchTip ou équivalent) sur les logs applicatifs.
- **Métriques à surveiller** : taux 5xx, latence P95, `/api/health`, connexions et saturation PostgreSQL, mémoire Redis, espace disque des volumes, taille des sauvegardes, échecs de sauvegarde.
- **Alertes minimales** :
  - `/api/health` non-OK pendant plus de 2 minutes ;
  - échec du job de sauvegarde ou sauvegarde plus ancienne que 24 h ;
  - disque > 80 % ;
  - taux d'erreur 5xx > 1 % ;
  - certificat TLS proche de l'expiration.

Test rapide après déploiement :

```bash
npm run smoke
# ou : ./scripts/smoke-test.sh https://app.example.com
```

## 5. CI/CD et qualité

Le workflow `.github/workflows/ci.yml` exécute à chaque push/PR :

1. `npm ci` + `prisma generate` + `prisma validate` ;
2. `npm run typecheck` ;
3. `npm run lint` ;
4. `npm run test` (tests unitaires Node) ;
5. `npm run build` ;
6. build de l'image Docker (`runner`) sans push.

Les tests unitaires (`tests/*.test.ts`, exécutés via `tsx --test`) couvrent déjà les helpers purs : géographie et frais de livraison, cycle de vie des commandes, validation Zod (téléphone, e-mail, mot de passe, produit, commerce), visuels produit (magic bytes, URLs) et formatage d'itinéraire.

Dependabot surveille les dépendances npm, les images Docker et les GitHub Actions. Les images de base sont épinglées par digest (`Dockerfile`, `docker/redis/Dockerfile`, `docker-compose.yml`) ; pour les mettre à jour, récupérer le nouveau digest (`docker buildx imagetools inspect <image>:<tag>`) puis mettre à jour la référence et relancer build + smoke test.

À ajouter ensuite :

- **tests d'intégration** API sur les règles métier avec une base de test (statuts de commande, auth, images) ;
- **tests E2E Playwright** : inscription, commande, prise en charge, validation boutique, livraison, images produit ;
- **tests de charge k6** : `/api/health`, catalogue, création de commande, suivi GPS et proxy routage ;
- **scan de vulnérabilités** (Trivy/Grype sur l'image, `npm audit`) et signature d'images ;
- environnements `staging` et `production` séparés, déploiement rolling/blue-green avec healthcheck, rollback documenté.

## 6. Runbooks d'incident

| Incident | Premiers gestes |
| --- | --- |
| `/api/health` dégradé | `docker compose ps` puis `docker compose logs app postgres redis minio` ; identifier le service en échec ; redémarrer le service concerné (`docker compose restart <service>`) |
| PostgreSQL indisponible | Vérifier l'espace disque et les logs ; redémarrer `postgres` ; si corruption, restaurer la dernière sauvegarde validée avec `restore.sh` |
| Redis indisponible | Redémarrer `redis` (ou configurer `REDIS_URL` sur l'hébergeur) ; les requêtes ne sont plus ralenties (échec immédiat) et le rate limiting bascule sur un compteur mémoire par instance, mais le SSE temps réel et le cache d'itinéraire sont dégradés (repli polling) |
| MinIO/S3 indisponible | Vérifier le disque et `minio` ; les images/reels ne seront plus servis ; restaurer le volume ou le bucket depuis une sauvegarde |
| OSRM externe en panne | Le proxy bascule en repli ligne directe ; vérifier `OSRM_BASE_URL` et la connectivité sortante |
| Déploiement cassé | Revenir au tag/commit précédent et reconstruire (`docker compose up -d --build`) ; les migrations Prisma sont à sens unique : si une migration destructive a été appliquée, restaurer la sauvegarde pré-déploiement |
| Fuite de secret | Révoquer/rotater le secret concerné, redémarrer les services, invalider les sessions (`UPDATE sessions SET "revokedAt" = NOW();`), auditer les logs |

## 7. Checklist de lancement

- [ ] `npm run check:prod` sans erreur, `.env` en `600`.
- [ ] Domaine réel + HTTPS (Caddy) et pare-feu 80/443 uniquement.
- [ ] `docker compose up -d --build` puis `docker compose ps` sain.
- [ ] `npm run smoke` réussi sur l'URL publique.
- [ ] Sauvegarde exécutée et **restauration testée** sur un environnement de test.
- [ ] Sauvegardes planifiées, copiées hors serveur et chiffrées.
- [ ] Supervision `/api/health`, erreurs et logs en place avec alertes.
- [ ] `ALLOW_PRODUCTION_SEED=false` et aucun compte de démonstration en base.
- [ ] CI verte (typecheck, lint, tests unitaires, build, image Docker) et Dependabot actif.
- [ ] Images de base épinglées par digest et revues à chaque mise à jour Dependabot.
- [ ] OSRM dédié prévu/actif et stratégie de tuiles de carte validée.
- [ ] Documents légaux (CGU, confidentialité, consentement géolocalisation) publiés.
- [ ] Procédure d'astreinte et contacts d'escalade définis.

## 8. Étapes produit suivantes

Hors périmètre strictement infrastructure, à prioriser pour une V1 complète :

1. **Notifications** : Web Push PWA (VAPID) + repli SMS/WhatsApp sur changement de statut et nouvelle commande.
2. **Paiement** : Orange Money / Moov Money / carte, ou paiement à la livraison avec rapprochement et preuves.
3. **Preuve de livraison** : photo, code OTP client ou signature.
4. **Géocodage d'adresses** et zones/frais de livraison par quartier.
5. **Administration/modération** : validation des commerces, litiges, remboursements, signalements.
6. **Multi-ville** : paramétrage des zones, frais et fonds de carte hors Bamako.
7. **Notifications push** : évaluer WebSocket/notifications push (mobile/desktop) et un fan-out SSE dédié à plus grande échelle.
