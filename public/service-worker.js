/**
 * Service Worker pour e-Kephale
 * Gère les notifications push natives et la mise en cache hors ligne.
 * Optimisé pour la performance et la consommation de données.
 */

const VERSION = "v24";

// En développement local, les assets Next.js ne sont pas servis sous des URL
// définitivement hashées : les mettre en cache « permanent » figeait les
// anciens CSS/JS. On n'intercepte donc aucune requête sur ces hôtes.
const IS_DEV = ["localhost", "127.0.0.1"].includes(self.location.hostname);
const CACHE_STATIC = `e-kephale-static-${VERSION}`;
const CACHE_DYNAMIC = `e-kephale-dynamic-${VERSION}`;
const CACHE_IMAGES = `e-kephale-images-${VERSION}`;
const CACHE_VIDEOS = `e-kephale-videos-${VERSION}`;

// Assets à mettre en cache immédiatement.
// La page d'accueil n'est pas précachée : elle est dynamique et protégée par
// authentification (elle serait mise en cache sous la forme d'une redirection).
const PRECACHE_ASSETS = [
  "/manifest.webmanifest",
  "/offline.html",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
];

// Installation du service worker
self.addEventListener("install", (event) => {
  console.log("[SW] Installation");

  event.waitUntil(
    caches
      .open(CACHE_STATIC)
      .then((cache) =>
        // Un asset manquant ne doit pas faire échouer l'installation du SW
        // (sinon les notifications push ne peuvent jamais s'activer).
        Promise.all(
          PRECACHE_ASSETS.map((asset) =>
            cache.add(asset).catch((error) => {
              console.warn("[SW] Précache ignoré pour", asset, error);
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

// Activation du service worker
self.addEventListener("activate", (event) => {
  console.log("[SW] Activation");

  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter(
              (name) =>
                name.startsWith("e-kephale-") &&
                name !== CACHE_STATIC &&
                name !== CACHE_DYNAMIC &&
                name !== CACHE_IMAGES &&
                name !== CACHE_VIDEOS
            )
            .map((name) => {
              console.log("[SW] Suppression ancien cache:", name);
              return caches.delete(name);
            })
        )
      )
      .then(() => self.clients.claim())
  );
});

// Réception des notifications push
self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch (error) {
      console.error("[SW] Erreur parsing push data:", error);
      try {
        payload = { message: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const rawData =
    payload.data && typeof payload.data === "object" ? payload.data : {};
  const type = payload.type || rawData.type;
  const data = {
    ...rawData,
    ...(type ? { type } : {}),
  };

  const title = payload.title || "e-Kephale";
  const body =
    payload.message ||
    payload.body ||
    "Vous avez une nouvelle notification";
  const actions = Array.isArray(payload.actions) ? payload.actions : undefined;

  // Un tag par entité (conversation, commande, reel…) : deux notifications de
  // types différents ou concernant deux entités ne s'écrasent pas, tandis
  // qu'une mise à jour de la même entité remplace la précédente.
  const entityId =
    data.conversationId || data.orderId || data.reelId || data.followerId;
  const tag =
    typeof payload.tag === "string" && payload.tag
      ? payload.tag
      : [type, entityId].filter(Boolean).join(":") || undefined;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: payload.icon || "/icons/icon-192x192.png",
      badge: payload.badge || "/icons/icon-192x192.png",
      tag,
      data,
      image: payload.image || undefined,
      actions: actions && actions.length > 0 ? actions : undefined,
      requireInteraction: Boolean(payload.requireInteraction),
      timestamp:
        typeof payload.timestamp === "number" ? payload.timestamp : Date.now(),
      vibrate: [200, 100, 200],
    })
  );
});

// Renouvellement de l'abonnement push par le navigateur (rotation ou
// expiration silencieuse, y compris quand l'application est fermée).
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        let subscription = event.newSubscription || null;

        if (!subscription) {
          const keyResponse = await fetch("/api/push/vapid-public-key", {
            cache: "no-store",
            credentials: "same-origin",
          });
          if (!keyResponse.ok) return;
          const payload = await keyResponse.json().catch(() => null);
          const publicKey =
            payload && typeof payload.publicKey === "string"
              ? payload.publicKey.trim()
              : "";
          if (!publicKey) return;

          subscription = await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          });
        }

        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch (error) {
        console.error(
          "[SW] Impossible de renouveler l'abonnement push:",
          error
        );
      }
    })()
  );
});

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Clic sur une notification
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data =
    event.notification.data && typeof event.notification.data === "object"
      ? event.notification.data
      : {};
  const type = data.type || event.notification.tag;

  let url = "/";

  // Navigation selon le type de notification
  switch (type) {
    case "NEW_MESSAGE":
      url = data.conversationId
        ? `/messages?c=${encodeURIComponent(data.conversationId)}`
        : "/messages";
      break;
    case "NEW_ORDER":
    case "ORDER_STATUS":
    case "DELIVERY_ASSIGNED":
    case "DELIVERY_ARRIVED":
      url = data.orderId
        ? `/commandes?order=${encodeURIComponent(data.orderId)}`
        : "/commandes";
      break;
    case "NEW_FOLLOWER":
      url = data.followerId
        ? `/profil?user=${encodeURIComponent(data.followerId)}`
        : "/profil";
      break;
    case "REEL_LIKE":
    case "REEL_COMMENT":
      url = data.reelId
        ? `/?reel=${encodeURIComponent(data.reelId)}`
        : "/";
      break;
    default:
      url = data.url || "/";
  }

  const targetUrl = new URL(url, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        // Si une fenêtre de l'application est déjà ouverte, la réutiliser.
        for (const client of clientList) {
          if (!client.url.startsWith(self.registration.scope)) continue;
          if ("focus" in client) {
            try {
              await client.focus();
            } catch {
              // Ignorer : on tente quand même la navigation.
            }
          }
          if ("navigate" in client && client.url !== targetUrl) {
            try {
              return await client.navigate(targetUrl);
            } catch {
              // Certains navigateurs refusent navigate() : ouvrir une fenêtre.
              break;
            }
          }
          return client;
        }
        // Sinon, ouvrir une nouvelle fenêtre
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

// Fermeture d'une notification
self.addEventListener("notificationclose", (event) => {
  console.log("[SW] Notification fermée", event);
});

// Gestion des fetch (stratégies de cache optimisées)
self.addEventListener("fetch", (event) => {
  // En développement, le navigateur doit toujours aller chercher le code et
  // les styles à jour auprès du serveur Next.js.
  if (IS_DEV) {
    return;
  }

  const { request } = event;
  const url = new URL(request.url);

  // Ignorer les requêtes non-GET
  if (request.method !== "GET") {
    return;
  }

  // Ne jamais intercepter les requêtes vers un autre domaine (S3, tuiles OSM…).
  if (url.origin !== self.location.origin) {
    return;
  }

  // Les API, les payloads RSC de navigation Next.js et le service worker
  // lui-même restent toujours servis par le réseau : jamais de cache pour les
  // données authentifiées (notifications, messages, commandes…).
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/data/") ||
    url.pathname === "/service-worker.js" ||
    request.headers.get("RSC") === "1" ||
    url.searchParams.has("_rsc")
  ) {
    return;
  }

  // Assets immuables (hashés par Next.js) et icônes : cache first permanent.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/")
  ) {
    event.respondWith(cacheFirstPermanent(request, CACHE_STATIC));
    return;
  }

  // Requêtes partielles (streaming vidéo) : le navigateur gère les plages.
  if (request.headers.has("range")) {
    return;
  }

  // Images : Cache first avec network fallback
  if (request.destination === "image" || url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg|ico)$/i)) {
    event.respondWith(cacheFirstWithNetwork(request, CACHE_IMAGES, 7 * 24 * 60 * 60 * 1000)); // 7 jours
    return;
  }

  // Vidéos : Cache first avec streaming
  if (request.destination === "video" || url.pathname.match(/\.(mp4|webm|mov)$/i)) {
    event.respondWith(cacheFirstWithNetwork(request, CACHE_VIDEOS, 24 * 60 * 60 * 1000)); // 1 jour
    return;
  }

  // Assets non hashés (JS, CSS, fonts) : Network first avec repli cache.
  if (
    request.destination === "script" ||
    request.destination === "style" ||
    request.destination === "font" ||
    url.pathname.match(/\.(js|css|woff|woff2|ttf)$/i)
  ) {
    event.respondWith(networkFirstWithCache(request, CACHE_STATIC));
    return;
  }

  // Pages HTML : Network first avec cache puis page hors ligne.
  if (
    request.mode === "navigate" ||
    request.destination === "document" ||
    request.headers.get("accept")?.includes("text/html")
  ) {
    event.respondWith(networkFirstDocument(request));
    return;
  }

  // Autres : Network only
  event.respondWith(fetch(request));
});

/**
 * Stratégie Cache First permanente pour les ressources immuables (fichiers
 * hashés /_next/static et icônes).
 */
async function cacheFirstPermanent(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok && response.status === 200) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const fallback = await cache.match(request);
    if (fallback) return fallback;
    throw error;
  }
}

/**
 * Stratégie Network First pour les navigations HTML : réseau d'abord pour
 * avoir la dernière version, puis cache de la page, puis page hors ligne.
 */
async function networkFirstDocument(request) {
  try {
    const response = await fetch(request);
    const cacheControl = response.headers.get("cache-control") || "";
    if (
      response &&
      response.ok &&
      response.status === 200 &&
      !cacheControl.includes("no-store")
    ) {
      const cache = await caches.open(CACHE_DYNAMIC);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cache = await caches.open(CACHE_DYNAMIC);
    const cached = await cache.match(request);
    if (cached) return cached;
    const offline = await caches.match("/offline.html");
    if (offline) return offline;
    throw error;
  }
}

/**
 * Stratégie Cache First : cherche d'abord dans le cache, sinon réseau.
 * Idéal pour les assets statiques et les médias.
 */
async function cacheFirstWithNetwork(request, cacheName, maxAge) {
  try {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);

    // Si en cache et pas expiré, retourner immédiatement
    if (cached) {
      const dateHeader = cached.headers.get("date");
      if (maxAge && dateHeader) {
        const age = Date.now() - new Date(dateHeader).getTime();
        if (age > maxAge) {
          // Expiré, rafraîchir en arrière-plan
          fetch(request)
            .then((response) => {
              if (response && response.ok && response.status === 200) {
                return cache.put(request, response.clone());
              }
            })
            .catch(() => {});
        }
      }
      return cached;
    }

    // Pas en cache, aller au réseau
    const response = await fetch(request);

    // Mettre en cache si succès
    if (response && response.ok && response.status === 200) {
      cache.put(request, response.clone()).catch(() => {});
    }

    return response;
  } catch (error) {
    console.error("[SW] Fetch error:", error);
    // Retourner le cache en dernier recours
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

/**
 * Stratégie Network First : essaie le réseau d'abord, fallback sur cache.
 * Idéal pour les pages dynamiques.
 */
async function networkFirstWithCache(request, cacheName) {
  try {
    const response = await fetch(request);

    // Mettre en cache si succès et si la réponse autorise le cache.
    const cacheControl = response.headers.get("cache-control") || "";
    if (
      response &&
      response.ok &&
      response.status === 200 &&
      !cacheControl.includes("no-store")
    ) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone()).catch(() => {});
    }

    return response;
  } catch (error) {
    // Erreur réseau, essayer le cache
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);

    if (cached) {
      console.log("[SW] Serving from cache (offline):", request.url);
      return cached;
    }

    throw error;
  }
}
