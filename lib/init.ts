/**
 * Initialisation côté serveur des services globaux.
 * À appeler une seule fois au démarrage de l'application.
 */

import "server-only";
import { configureWebPush } from "./web-push";

let initialized = false;

export function initializeServices() {
  if (initialized) return;

  // Configurer Web Push
  configureWebPush();

  initialized = true;
  console.log("[Init] Services initialized");
}
