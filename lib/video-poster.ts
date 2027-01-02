/**
 * Génération de miniatures (posters) pour les vidéos côté navigateur.
 *
 * - À l'upload : capture d'une image JPEG depuis le fichier vidéo local.
 * - Repli pour les anciennes vidéos sans poster : capture paresseuse depuis
 *   l'URL (métadonnées uniquement, aucune lecture automatique).
 */

const DEFAULT_TIMEOUT_MS = 9_000;
const MAX_POSTER_WIDTH = 720;
const POSTER_QUALITY = 0.78;
const URL_POSTER_CACHE_LIMIT = 40;

const posterFromUrlCache = new Map<string, Promise<string | null>>();

function waitForMediaEvent(
  media: HTMLMediaElement,
  eventName: string,
  timeoutMs: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      media.removeEventListener(eventName, onEvent);
      media.removeEventListener("error", onError);
    };
    const onEvent = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Vidéo illisible"));
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Délai dépassé"));
    }, timeoutMs);
    media.addEventListener(eventName, onEvent, { once: true });
    media.addEventListener("error", onError, { once: true });
  });
}

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== "function") {
      resolve();
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

async function drawPosterBlob(
  video: HTMLVideoElement,
): Promise<Blob | null> {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (sourceWidth <= 0 || sourceHeight <= 0) return null;

  const scale = Math.min(1, MAX_POSTER_WIDTH / sourceWidth);
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0, width, height);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob),
      "image/jpeg",
      POSTER_QUALITY,
    );
  });
}

async function waitForPosterFrame(
  video: HTMLVideoElement,
  timeoutMs: number,
): Promise<void> {
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const target =
    duration > 0.25 ? Math.min(0.2, Math.max(0.05, duration / 2)) : 0;

  if (target > 0) {
    if (Math.abs(video.currentTime - target) > 0.01) {
      const seeked = waitForMediaEvent(video, "seeked", timeoutMs);
      video.currentTime = target;
      await seeked;
    } else if (video.readyState >= 2) {
      // Déjà positionnée sur une frame décodée.
    }
  }

  if (video.readyState < 2) {
    await waitForMediaEvent(video, "loadeddata", timeoutMs);
  }
  await nextAnimationFrame();
}

/** Capture un poster JPEG depuis un fichier vidéo local (avant upload). */
export async function captureVideoPoster(
  source: Blob,
  options: { timeoutMs?: number } = {},
): Promise<File | null> {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return null;
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const objectUrl = URL.createObjectURL(source);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;

  try {
    const metadata = waitForMediaEvent(video, "loadedmetadata", timeoutMs);
    video.src = objectUrl;
    video.load();
    await metadata;
    await waitForPosterFrame(video, timeoutMs);
    const blob = await drawPosterBlob(video);
    if (!blob) return null;
    return new File([blob], "poster.jpg", { type: "image/jpeg" });
  } catch {
    return null;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Capture paresseuse d'un poster depuis l'URL d'une vidéo existante sans
 * miniature. Charge uniquement les métadonnées (jamais de lecture auto) et
 * mémorise un object URL par vidéo pour la session.
 */
export function captureVideoPosterFromUrl(url: string): Promise<string | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  const existing = posterFromUrlCache.get(url);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    try {
      const metadata = waitForMediaEvent(video, "loadedmetadata", 8_000);
      video.src = url;
      video.load();
      await metadata;
      await waitForPosterFrame(video, 5_000);
      const blob = await drawPosterBlob(video);
      return blob ? URL.createObjectURL(blob) : null;
    } catch {
      return null;
    } finally {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  })();

  posterFromUrlCache.set(url, task);
  if (posterFromUrlCache.size > URL_POSTER_CACHE_LIMIT) {
    const oldest = posterFromUrlCache.keys().next().value;
    if (oldest && oldest !== url) posterFromUrlCache.delete(oldest);
  }
  return task;
}
