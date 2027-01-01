"use client";

import { useEffect, useState } from "react";

/**
 * Hook pour gérer les notifications push natives.
 * S'occupe de l'enregistrement du service worker et de l'abonnement push.
 */
export function usePushNotifications() {
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Vérifier si les notifications push sont supportées
    const checkSupport = () => {
      const supported =
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window;
      setIsSupported(supported);
      return supported;
    };

    if (!checkSupport()) {
      setIsLoading(false);
      return;
    }

    // Vérifier l'état de l'abonnement
    const checkSubscription = async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        
        if (subscription) {
          // On a un abonnement côté client
          setIsSubscribed(true);
        } else {
          // Pas d'abonnement côté client, vérifier si on en a un côté serveur
          // Si oui, le nettoyer pour éviter les incohérences
          setIsSubscribed(false);
        }
      } catch (err) {
        console.error("[Push] Erreur vérification abonnement:", err);
        setError("Impossible de vérifier l'abonnement");
        setIsSubscribed(false);
      } finally {
        setIsLoading(false);
      }
    };

    void checkSubscription();
  }, []);

  const requestPermission = async (): Promise<boolean> => {
    if (!isSupported) {
      setError("Les notifications ne sont pas supportées sur cet appareil");
      return false;
    }

    try {
      const permission = await Notification.requestPermission();
      return permission === "granted";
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

    try {
      // Demander la permission
      const hasPermission = await requestPermission();
      if (!hasPermission) {
        setError("Permission refusée");
        setIsLoading(false);
        return false;
      }

      // Enregistrer le service worker
      let registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        registration = await navigator.serviceWorker.register("/service-worker.js", {
          scope: "/",
        });
        await navigator.serviceWorker.ready;
      }

      // Obtenir la clé publique VAPID du serveur
      const response = await fetch("/api/push/vapid-public-key");
      if (!response.ok) {
        throw new Error("Impossible d'obtenir la clé VAPID");
      }
      const { publicKey } = await response.json();

      // S'abonner aux notifications push
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });

      // Envoyer l'abonnement au serveur
      const saveResponse = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });

      if (!saveResponse.ok) {
        const errorData = await saveResponse.json().catch(() => ({}));
        console.error("[Push] Erreur serveur:", saveResponse.status, errorData);
        throw new Error(
          errorData.details || errorData.error || "Impossible d'enregistrer l'abonnement"
        );
      }

      setIsSubscribed(true);
      setIsLoading(false);
      return true;
    } catch (err) {
      console.error("[Push] Erreur abonnement:", err);
      setError(
        err instanceof Error ? err.message : "Erreur lors de l'abonnement"
      );
      setIsLoading(false);
      return false;
    }
  };

  const unsubscribe = async (): Promise<boolean> => {
    if (!isSupported) {
      return false;
    }

    setIsLoading(true);
    setError(null);

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        setIsSubscribed(false);
        setIsLoading(false);
        return true;
      }

      // Se désabonner
      await subscription.unsubscribe();

      // Informer le serveur
      await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });

      setIsSubscribed(false);
      setIsLoading(false);
      return true;
    } catch (err) {
      console.error("[Push] Erreur désabonnement:", err);
      setError("Impossible de se désabonner");
      setIsLoading(false);
      return false;
    }
  };

  return {
    isSupported,
    isSubscribed,
    isLoading,
    error,
    subscribe,
    unsubscribe,
    requestPermission,
  };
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
