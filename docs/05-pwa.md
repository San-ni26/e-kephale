# 05 — PWA (Progressive Web App)

## Fichiers concernés

| Fichier | Rôle |
| --- | --- |
| `app/manifest.ts` | Manifeste web généré sur `/manifest.webmanifest` |
| `app/layout.tsx` | Métadonnées PWA (`manifest`, `appleWebApp`, `viewport`) |
| `public/sw.js` | Service worker |
| `components/pwa-register.tsx` | Enregistrement du service worker (production uniquement) |
| `public/offline.html` | Page de secours hors ligne |
| `public/icons/*` | Icônes PWA (SVG + PNG) |
| `app/icon.svg` / `app/apple-icon.png` | Favicon et icône Apple |
| `next.config.ts` | En-têtes `/sw.js` et `/manifest.webmanifest` |

## Manifeste

`app/manifest.ts` définit :

- `name` / `short_name` : **e-Kephale**
- `display`: `standalone`
- `theme_color`: `#000000`, `background_color`: `#ffffff` (thème noir & blanc)
- Icônes : 192×192, 512×512, maskable 512×512 (PNG) + SVG

## Service worker (`public/sw.js`)

Stratégies :

1. **Sécurité** : aucune requête API (`/api/`), données Next (`/_next/data/`) ou authentification (`/auth/`) n'est mise en cache.
2. **Navigations** : réseau d'abord, puis fallback vers `/offline.html` si le réseau échoue.
3. **Ressources statiques** (`/_next/static/`, `/icons/`) : cache d'abord, avec mise en cache à la volée (same-origin uniquement).
4. **Notifications push** : gestionnaire `push` + clic de notification (point d'extension).
5. `skipWaiting()` + `clients.claim()` pour prendre la main rapidement, purge des anciens caches à l'activation.

Le service worker est enregistré uniquement en production :

```ts
if (process.env.NODE_ENV !== "production") return;
navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
```

`updateViaCache: "none"` garantit que les mises à jour du SW ne sont pas bloquées par le cache HTTP.

## En-têtes spécifiques

Dans `next.config.ts` :

- `/sw.js` → `Content-Type: application/javascript; charset=utf-8`, `Cache-Control: no-cache, no-store, must-revalidate`, `Service-Worker-Allowed: /`
- `/manifest.webmanifest` → `Content-Type: application/manifest+json`

## Icônes

Les PNG sont générés depuis les SVG :

```bash
# Exemple avec sharp (déjà disponible en dépendance transitive)
node -e 'const sharp=require("sharp"); /* ... */'
```

Pour remplacer l'icône : modifiez `public/icons/icon.svg` et `public/icons/icon-maskable.svg`, puis régénérez :

- `public/icons/icon-192x192.png`
- `public/icons/icon-512x512.png`
- `public/icons/icon-maskable-512x512.png`
- `app/apple-icon.png` (180×180)

## Tester localement

1. Build de production : `npm run build && npm run start`
2. Ouvrir l'application (HTTPS ou `localhost`, requis pour le service worker).
3. Dans les DevTools → Application → Service Workers, vérifier l'enregistrement.
4. Passer hors ligne (Network → Offline) puis recharger : `/offline.html` doit s'afficher.

## Notifications push (extension)

Le service worker contient déjà les gestionnaires `push` et `notificationclick`. Pour activer les notifications, ajoutez :

- des clés VAPID (par exemple `web-push generate-vapid-keys`),
- une route serveur d'abonnement stockant les souscriptions (modèle Prisma à ajouter),
- l'autorisation `Notification` côté client.

## Installation sur mobile

- Android/Chrome : bannière d'installation automatique ou menu « Installer l'application ».
- iOS/Safari : Partager → « Sur l'écran d'accueil ».

L'application doit être servie en **HTTPS** (Caddy s'en charge en production).
