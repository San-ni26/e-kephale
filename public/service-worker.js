/**
 * Service Worker pour e-Kephale
 * Gère les notifications push natives et la mise en cache hors ligne.
 * Optimisé pour la performance et la consommation de données.
 */

const CACHE_NAME = "e-kephale-v2";
const CACHE_STATIC = "e-kephale-static-v2";
const CACHE_DYNAMIC = "e-kephale-dynamic-v2";
const CACHE_IMAGES = "e-kephale-images-v2";
const CACHE_VIDEOS = "e-kephale-videos-v2";

// Assets à mettre en cache immédiatement
const PRECACHE_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
];

// Installation du service worker
self.addEventListener("install", (event) => {
  console.log("[SW] Installation");
  
  event.waitUntil(
    caches.open(CACHE_STATIC).then((cache) => {
      console.log("[SW] Précache des assets statiques");
      return cache.addAll(PRECACHE_ASSETS);
    })
  );
  
  self.skipWaiting();
});

// Activation du service worker
self.addEventListener("activate", (event) => {
  console.log("[SW] Activation");
  
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => 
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
      );
    })
  );
  
  return self.clients.claim();
});

// Réception des notifications push
self.addEventListener("push", (event) => {
  console.log("[SW] Push reçu", event);

  let data = {
    title: "e-Kephale",
    body: "Vous avez une nouvelle notification",
    icon: "/icons/icon-192x192.png",
    badge: "/icons/icon-192x192.png",
    tag: "notification",
    data: {},
  };

  if (event.data) {
    try {
      const payload = event.data.json();
      data = {
        title: payload.title || data.title,
        body: payload.message || data.body,
        icon: data.icon,
        badge: data.badge,
        tag: payload.type || data.tag,
        data: payload.data || {},
        image: payload.image,
        actions: payload.actions || [],
        requireInteraction: payload.requireInteraction || false,
      };
    } catch (error) {
      console.error("[SW] Erreur parsing push data:", error);
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon,
      badge: data.badge,
      tag: data.tag,
      data: data.data,
      image: data.image,
      actions: data.actions,
      requireInteraction: data.requireInteraction,
      vibrate: [200, 100, 200],
    })
  );
});

// Clic sur une notification
self.addEventListener("notificationclick", (event) => {
  console.log("[SW] Notification cliquée", event);

  event.notification.close();

  const data = event.notification.data || {};
  let url = "/";

  // Navigation selon le type de notification
  switch (data.type) {
    case "NEW_MESSAGE":
      url = data.conversationId
        ? `/messages?conversation=${data.conversationId}`
        : "/messages";
      break;
    case "NEW_ORDER":
    case "ORDER_STATUS":
    case "DELIVERY_ASSIGNED":
    case "DELIVERY_ARRIVED":
      url = data.orderId ? `/commandes?order=${data.orderId}` : "/commandes";
      break;
    case "NEW_FOLLOWER":
      url = data.followerId ? `/profil?user=${data.followerId}` : "/profil";
      break;
    case "REEL_LIKE":
    case "REEL_COMMENT":
      url = data.reelId ? `/?reel=${data.reelId}` : "/";
      break;
    default:
      url = data.url || "/";
  }

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        // Si une fenêtre est déjà ouverte, la focus
        for (const client of clientList) {
          if (client.url.includes(self.registration.scope) && "focus" in client) {
            return client.focus().then(() => client.navigate(url));
          }
        }
        // Sinon, ouvrir une nouvelle fenêtre
        if (clients.openWindow) {
          return clients.openWindow(url);
        }
      })
  );
});

// Fermeture d'une notification
self.addEventListener("notificationclose", (event) => {
  console.log("[SW] Notification fermée", event);
});

// Gestion des fetch (stratégies de cache optimisées)
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignorer les requêtes non-GET
  if (request.method !== "GET") {
    return;
  }

  // API calls : Network first avec fallback
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirstWithCache(request, CACHE_DYNAMIC));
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

  // Assets statiques (JS, CSS, fonts) : Cache first
  if (request.destination === "script" || 
      request.destination === "style" || 
      request.destination === "font" ||
      url.pathname.match(/\.(js|css|woff|woff2|ttf)$/i)) {
    event.respondWith(cacheFirstWithNetwork(request, CACHE_STATIC));
    return;
  }

  // Pages HTML : Network first avec cache fallback
  if (request.destination === "document" || request.headers.get("accept")?.includes("text/html")) {
    event.respondWith(networkFirstWithCache(request, CACHE_DYNAMIC));
    return;
  }

  // Autres : Network only
  event.respondWith(fetch(request));
});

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
          fetch(request).then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
          }).catch(() => {});
        }
      }
      return cached;
    }

    // Pas en cache, aller au réseau
    const response = await fetch(request);
    
    // Mettre en cache si succès
    if (response && response.ok && response.status === 200) {
      cache.put(request, response.clone());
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
 * Idéal pour les API et le contenu dynamique.
 */
async function networkFirstWithCache(request, cacheName) {
  try {
    const response = await fetch(request);
    
    // Mettre en cache si succès
    if (response && response.ok && response.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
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
