"use client";

import { useEffect, useState } from "react";

const SERVICE_WORKER_URL = "/service-worker.js";
const SERVICE_WORKER_SCOPE = "/";
const REGISTRATION_TIMEOUT_MS = 8_000;

type PushPermission = NotificationPermission | "unsupported";

/**
 * Sur iOS, le Web Push n'est autorisé que pour une PWA installée sur l'écran
 * d'accueil. Dans un onglet Safari, l'abonnement échoue silencieusement.
 */
function requiresHomeScreenInstall(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") {
    return false;
  }
  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isIos) return false;

  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !standalone;
}

/**
 * Enregistre le service worker si nécessaire puis attend qu'il soit actif.
 * Le délai borne l'attente si le navigateur n'active jamais le worker.
 */
async function getActiveRegistration(): Promise<ServiceWorkerRegistration> {
  let registration = await navigator.serviceWorker.getRegistration(
    SERVICE_WORKER_SCOPE,
  );

  if (!registration) {
    registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL, {
      scope: SERVICE_WORKER_SCOPE,
      updateViaCache: "none",
    });
  }

  if (registration.active) return registration;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Le service worker n'est pas prêt.")),
          REGISTRATION_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Hook pour gérer les notifications push natives.
 * S'occupe de l'enregistrement du service worker et de l'abonnement push.
 */
export function usePushNotifications() {
  const [isSupported, setIsSupported] = useState(false);
  const [needsInstall, setNeedsInstall] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [permission, setPermission] = useState<PushPermission>("default");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const browserSupported =
      typeof window !== "undefined" &&
      window.isSecureContext !== false &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    const installRequired = browserSupported && requiresHomeScreenInstall();
    const supported = browserSupported && !installRequired;

    setNeedsInstall(installRequired);
    setIsSupported(supported);

    if (!supported) {
      setPermission("unsupported");
      setIsLoading(false);
      return;
    }

    setPermission(Notification.permission);

    async function checkSubscription() {
      try {
        const registration = await getActiveRegistration();
        const subscription = await registration.pushManager.getSubscription();
        if (cancelled) return;

        if (subscription && Notification.permission === "granted") {
          setIsSubscribed(true);

          // Resynchronise l'abonnement avec le serveur : garantit que
          // l'appareil est bien rattaché au compte actuellement connecté
          // (changement de compte sur le même navigateur, base réinitialisée…).
          try {
            const response = await fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(subscription.toJSON()),
            });
            if (!cancelled && response.status === 401) {
              setIsSubscribed(false);
            }
          } catch {
            // Hors ligne : l'abonnement local reste valide, le serveur sera
            // resynchronisé à la prochaine ouverture.
          }
        } else {
          setIsSubscribed(false);
        }
      } catch (err) {
        console.error("[Push] Erreur vérification abonnement:", err);
        if (!cancelled) setIsSubscribed(false);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void checkSubscription();
    return () => {
      cancelled = true;
    };
  }, []);

  const requestPermission = async (): Promise<boolean> => {
    if (!isSupported) {
      setError("Les notifications ne sont pas supportées sur cet appareil");
      return false;
    }

    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        setError(null);
        return true;
      }
      setError(
        result === "denied"
          ? "Notifications bloquées par le navigateur. Autorisez-les dans les réglages du site."
          : "Permission refusée",
      );
      return false;
    } catch (err) {
      console.error("[Push] Erreur demande permission:", err);
      setError("Impossible de demander la permission");
      return false;
    }
  };

  const subscribe = async (): Promise<boolean> => {
    if (!isSupported) {
      setError("Les notifications ne sont pas supportées sur cet appareil");
      return false;
    }

    setIsLoading(true);
    setError(null);
    let createdSubscription: PushSubscription | null = null;

    try {
      // Demander la permission (doit rester dans le geste utilisateur).
      if (Notification.permission === "denied") {
        setPermission("denied");
        throw new Error(
          "Notifications bloquées par le navigateur. Autorisez-les dans les réglages du site.",
        );
      }

      if (Notification.permission !== "granted") {
        const hasPermission = await requestPermission();
        if (!hasPermission) {
          return false;
        }
      }

      const registration = await getActiveRegistration();
      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        const response = await fetch("/api/push/vapid-public-key", {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(
            response.status === 503
              ? "Les notifications push ne sont pas configurées sur le serveur."
              : "Impossible d'obtenir la clé VAPID",
          );
        }

        const payload = (await response.json().catch(() => null)) as
          | { publicKey?: unknown }
          | null;
        const publicKey =
          typeof payload?.publicKey === "string"
            ? payload.publicKey.trim()
            : "";
        if (!publicKey) {
          throw new Error("Clé publique VAPID invalide");
        }

        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        });
        createdSubscription = subscription;
      }

      const saveResponse = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });

      if (!saveResponse.ok) {
        const errorData = (await saveResponse.json().catch(() => ({}))) as {
          error?: string;
        };
        console.error("[Push] Erreur serveur:", saveResponse.status, errorData);
        throw new Error(
          errorData.error || "Impossible d'enregistrer l'abonnement",
        );
      }

      setIsSubscribed(true);
      return true;
    } catch (err) {
      // Ne pas laisser un abonnement navigateur orphelin si le serveur a
      // refusé son enregistrement.
      if (createdSubscription) {
        await createdSubscription.unsubscribe().catch(() => undefined);
      }
      console.error("[Push] Erreur abonnement:", err);
      setError(
        err instanceof Error ? err.message : "Erreur lors de l'abonnement",
      );
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const unsubscribe = async (): Promise<boolean> => {
    if (!isSupported) {
      return false;
    }

    setIsLoading(true);
    setError(null);

    try {
      const registration = await navigator.serviceWorker.getRegistration(
        SERVICE_WORKER_SCOPE,
      );
      const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;

      if (!subscription) {
        setIsSubscribed(false);
        return true;
      }

      // Informer le serveur (au mieux) puis se désabonner côté navigateur.
      try {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
      } catch (err) {
        console.warn("[Push] Désinscription serveur impossible:", err);
      }

      await subscription.unsubscribe();
      setIsSubscribed(false);
      return true;
    } catch (err) {
      console.error("[Push] Erreur désabonnement:", err);
      setError("Impossible de se désabonner");
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    isSupported,
    needsInstall,
    isSubscribed,
    permission,
    isLoading,
    error,
    subscribe,
    unsubscribe,
    requestPermission,
  };
}

/**
 * Supprime l'abonnement push de l'appareil courant (appelé à la déconnexion)
 * pour éviter qu'un utilisateur déconnecté ne continue de recevoir ses alertes.
 */
export async function detachDevicePushSubscription(): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  try {
    const registration = await navigator.serviceWorker.getRegistration(
      SERVICE_WORKER_SCOPE,
    );
    const subscription = registration
      ? await registration.pushManager.getSubscription()
      : null;

    if (subscription) {
      try {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
      } catch {
        // La désinscription locale ci-dessous suffit à couper les alertes.
      }
      await subscription.unsubscribe().catch(() => undefined);
    }

    try {
      window.localStorage.removeItem("push-prompt-dismissed");
    } catch {
      // Stockage indisponible (navigation privée).
    }
  } catch (err) {
    console.warn("[Push] Nettoyage de l'abonnement impossible:", err);
  }
}

/**
 * Convertit une clé VAPID base64 en Uint8Array.
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
