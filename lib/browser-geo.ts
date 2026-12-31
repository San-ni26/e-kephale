/** Accès à la géolocalisation du navigateur (côté client uniquement). */

import type { Coordinates } from "@/lib/geo";

export function requestCurrentPosition(options?: PositionOptions): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("La géolocalisation n'est pas disponible sur cet appareil."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(
            new Error(
              "Localisation refusée. Autorisez l'accès à votre position dans le navigateur.",
            ),
          );
          return;
        }
        reject(new Error("Position indisponible pour le moment. Réessayez."));
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 15000,
        ...options,
      },
    );
  });
}
