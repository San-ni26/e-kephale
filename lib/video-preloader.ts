/**
 * Préchargement intelligent des vidéos pour un défilement fluide.
 * Télécharge les vidéos suivantes en arrière-plan.
 */

interface PreloadRequest {
  url: string;
  priority: number;
  abortController: AbortController;
}

class VideoPreloader {
  private queue: PreloadRequest[] = [];
  private loading = new Set<string>();
  private loaded = new Set<string>();
  private cache = new Map<string, Blob>();
  private maxCacheSize = 50 * 1024 * 1024; // 50 MB
  private currentCacheSize = 0;
  private maxConcurrent = 2;

  /**
   * Précharge une vidéo avec une priorité donnée.
   * Priority: 0 = haute (vidéo suivante), 1 = moyenne, 2 = basse
   */
  preload(url: string, priority = 1): void {
    // Déjà chargée ou en cours
    if (this.loaded.has(url) || this.loading.has(url)) {
      return;
    }

    // Déjà dans la queue, mettre à jour la priorité
    const existing = this.queue.find((req) => req.url === url);
    if (existing) {
      existing.priority = Math.min(existing.priority, priority);
      this.queue.sort((a, b) => a.priority - b.priority);
      return;
    }

    // Ajouter à la queue
    const abortController = new AbortController();
    this.queue.push({ url, priority, abortController });
    this.queue.sort((a, b) => a.priority - b.priority);

    // Démarrer le téléchargement si sous la limite
    if (this.loading.size < this.maxConcurrent) {
      void this.processQueue();
    }
  }

  /**
   * Annule le préchargement d'une vidéo.
   */
  cancel(url: string): void {
    const index = this.queue.findIndex((req) => req.url === url);
    if (index !== -1) {
      this.queue[index]!.abortController.abort();
      this.queue.splice(index, 1);
    }
  }

  /**
   * Vérifie si une vidéo est en cache.
   */
  has(url: string): boolean {
    return this.cache.has(url);
  }

  /**
   * Récupère une vidéo du cache.
   */
  get(url: string): Blob | null {
    return this.cache.get(url) ?? null;
  }

  /**
   * Crée une URL Blob pour une vidéo en cache.
   */
  createObjectURL(url: string): string | null {
    const blob = this.cache.get(url);
    return blob ? URL.createObjectURL(blob) : null;
  }

  /**
   * Nettoie les vidéos les moins récemment utilisées.
   */
  private evictOldest(): void {
    if (this.cache.size === 0) return;

    // Pour simplifier, on vide juste la moitié du cache
    // Dans une vraie implémentation, on garderait un LRU
    const entries = Array.from(this.cache.entries());
    const toKeep = Math.floor(entries.length / 2);

    this.cache.clear();
    this.currentCacheSize = 0;

    for (let i = entries.length - toKeep; i < entries.length; i++) {
      const [url, blob] = entries[i]!;
      this.cache.set(url, blob);
      this.currentCacheSize += blob.size;
    }
  }

  /**
   * Traite la queue de préchargement.
   */
  private async processQueue(): Promise<void> {
    while (this.queue.length > 0 && this.loading.size < this.maxConcurrent) {
      const request = this.queue.shift();
      if (!request) break;

      this.loading.add(request.url);

      try {
        const response = await fetch(request.url, {
          signal: request.abortController.signal,
          // Mode CORS pour supporter les CDN
          mode: "cors",
          // Inclure les credentials si l'URL est locale (auth requise)
          credentials: request.url.startsWith(window.location.origin) ? "include" : "omit",
        });

        if (!response.ok) {
          // Si 401, la vidéo nécessite une authentification
          if (response.status === 401) {
            console.warn(`[VideoPreloader] Authentication required for ${request.url}`);
            this.loading.delete(request.url);
            return;
          }
          throw new Error(`HTTP ${response.status}`);
        }

        const blob = await response.blob();
        const size = blob.size;

        // Vérifier la taille du cache
        if (this.currentCacheSize + size > this.maxCacheSize) {
          this.evictOldest();
        }

        // Ajouter au cache
        this.cache.set(request.url, blob);
        this.currentCacheSize += size;
        this.loaded.add(request.url);

        console.log(
          `[VideoPreloader] Loaded ${request.url} (${(size / 1024).toFixed(0)}KB)`
        );
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          console.error(`[VideoPreloader] Failed to load ${request.url}:`, error);
        }
      } finally {
        this.loading.delete(request.url);
      }
    }
  }

  /**
   * Nettoie tout le cache.
   */
  clear(): void {
    this.cache.clear();
    this.loaded.clear();
    this.currentCacheSize = 0;
    this.queue.forEach((req) => req.abortController.abort());
    this.queue = [];
  }

  /**
   * Statistiques du cache.
   */
  stats(): {
    cacheSize: number;
    cacheCount: number;
    loading: number;
    queued: number;
  } {
    return {
      cacheSize: this.currentCacheSize,
      cacheCount: this.cache.size,
      loading: this.loading.size,
      queued: this.queue.length,
    };
  }
}

// Instance globale
export const videoPreloader = new VideoPreloader();

// Debug dans la console
if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
  (window as any).videoPreloader = videoPreloader;
}
