"use client";

import { useEffect } from "react";

/**
 * Registers the e-Kephale service worker so the app is installable,
 * can receive push notifications, and serve an offline fallback page.
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register(
          "/service-worker.js",
          { scope: "/", updateViaCache: "none" }
        );
        console.log("[PWA] Service worker registered:", registration.scope);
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
  }, []);

  return null;
}
