"use client";

import { useEffect } from "react";

/**
 * Registers the e-Kephale service worker so the app is installable,
 * can receive push notifications, and serve an offline fallback page.
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    // Recharger une seule fois quand un nouveau service worker prend le
    // contrôle (mise à jour de l'app installée sans désinstallation manuelle).
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register(
          "/service-worker.js",
          { scope: "/", updateViaCache: "none" }
        );
        console.log("[PWA] Service worker registered:", registration.scope);
        // Forcer la vérification d'une nouvelle version à chaque ouverture.
        await registration.update().catch(() => undefined);
      } catch (error) {
        console.error("[PWA] Service worker registration failed:", error);
      }
    };

    // Enregistrer dès le chargement en développement et production
    if (document.readyState === "complete") {
      void register();
    } else {
      window.addEventListener("load", () => void register());
    }

    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange
      );
    };
  }, []);

  return null;
}
