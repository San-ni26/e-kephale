/**
 * Cache persistant avec IndexedDB pour le mode hors ligne.
 * Plus puissant que localStorage (pas de limite de 5MB, stocke des Blobs).
 */

const DB_NAME = "ekephale-cache";
const DB_VERSION = 1;
const STORE_NAME = "cache";

interface CacheEntry<T = unknown> {
  key: string;
  data: T;
  etag: string | null;
  timestamp: number;
  expiresAt?: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("timestamp", "timestamp", { unique: false });
      }
    };
  });

  return dbPromise;
}

/**
 * Lit une entrée du cache IndexedDB.
 */
export async function readIDBCache<T = unknown>(
  key: string
): Promise<CacheEntry<T> | null> {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(key);

    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const entry = request.result as CacheEntry<T> | undefined;
        
        // Vérifier l'expiration
        if (entry && entry.expiresAt && Date.now() > entry.expiresAt) {
          // Expiré, supprimer et retourner null
          void deleteIDBCache(key);
          resolve(null);
          return;
        }
        
        resolve(entry ?? null);
      };
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("[IDBCache] Read error:", error);
    return null;
  }
}

/**
 * Écrit une entrée dans le cache IndexedDB.
 */
export async function writeIDBCache<T = unknown>(
  key: string,
  data: T,
  etag: string | null,
  ttlMs?: number
): Promise<void> {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    const entry: CacheEntry<T> = {
      key,
      data,
      etag,
      timestamp: Date.now(),
      expiresAt: ttlMs ? Date.now() + ttlMs : undefined,
    };

    const request = store.put(entry);

    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("[IDBCache] Write error:", error);
  }
}

/**
 * Supprime une entrée du cache.
 */
export async function deleteIDBCache(key: string): Promise<void> {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const request = store.delete(key);

    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("[IDBCache] Delete error:", error);
  }
}

/**
 * Nettoie les entrées expirées (appelé périodiquement).
 */
export async function cleanupIDBCache(): Promise<void> {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const index = store.index("timestamp");
    const request = index.openCursor();

    const now = Date.now();
    const toDelete: string[] = [];

    return new Promise((resolve, reject) => {
      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (cursor) {
          const entry = cursor.value as CacheEntry;
          if (entry.expiresAt && now > entry.expiresAt) {
            toDelete.push(entry.key);
          }
          cursor.continue();
        } else {
          // Suppression en batch
          Promise.all(toDelete.map((key) => store.delete(key)))
            .then(() => resolve())
            .catch(reject);
        }
      };
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("[IDBCache] Cleanup error:", error);
  }
}

/**
 * Vide tout le cache.
 */
export async function clearIDBCache(): Promise<void> {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const request = store.clear();

    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("[IDBCache] Clear error:", error);
  }
}

// Nettoyer le cache expiré au chargement
if (typeof window !== "undefined") {
  void cleanupIDBCache();
  
  // Nettoyer périodiquement (toutes les heures)
  setInterval(() => void cleanupIDBCache(), 3600000);
}
