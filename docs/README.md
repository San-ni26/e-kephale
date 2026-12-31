# Documentation e-Kephale

Tous les fichiers `.md` de documentation du projet sont centralisés dans ce dossier `docs/`.

## Sommaire

| Fiche | Contenu |
| --- | --- |
| [01-architecture.md](./01-architecture.md) | Vue d'ensemble, stack technique et schéma d'infrastructure |
| [02-installation.md](./02-installation.md) | Installation locale, variables d'environnement et démarrage |
| [03-shadcn-ui.md](./03-shadcn-ui.md) | Configuration shadcn/ui, thème noir & blanc, ajout de composants |
| [04-base-de-donnees-prisma.md](./04-base-de-donnees-prisma.md) | Prisma 7, schéma, migrations, client et bonnes pratiques |
| [05-pwa.md](./05-pwa.md) | Manifeste, service worker, mode hors ligne, icônes et notifications |
| [06-docker.md](./06-docker.md) | Stack Docker, réseaux, volumes, durcissement et commandes |
| [07-securite.md](./07-securite.md) | Configuration de sécurité complète et checklist de production |
| [08-api-et-infrastructure.md](./08-api-et-infrastructure.md) | Routes API, healthcheck et modules serveur (`lib/`) |
| [09-depannage.md](./09-depannage.md) | Problèmes fréquents et solutions |
| [10-fonctionnalites.md](./10-fonctionnalites.md) | Reels, carte des commerces (tuiles OpenStreetMap temporaires, fond Mali local conservé), messagerie, paramètres, authentification e-mail ou téléphone, espace livreur et itinéraire OSRM, suivi live, seed de démo |
| [11-production.md](./11-production.md) | Mise en production, sauvegardes/restauration, supervision, CI/CD, runbooks et montée en charge |

## Règles de documentation

- Toute nouvelle fonctionnalité importante doit être accompagnée d'une fiche `.md` dans ce dossier.
- Les fiches sont numérotées pour conserver un ordre de lecture logique.
- Les secrets ne doivent jamais apparaître dans la documentation : utiliser des placeholders (`CHANGE_ME`).
- Mettre à jour ce sommaire à chaque ajout ou renommage de fiche.

## Nom de l'application

**e-Kephale** — nom utilisé dans les métadonnées, le manifeste PWA, les icônes et l'interface.
