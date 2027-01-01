import "server-only";
import { getRedis, isRedisReady } from "@/lib/redis";

/**
 * Bus temps réel léger basé sur Redis Pub/Sub.
 *
 * Les événements publiés sont de simples signaux d'invalidation (« quelque
 * chose a changé ») : aucune donnée sensible (adresse, téléphone, position)
 * n'est envoyée sur le canal. Les clients rechargent ensuite leurs données via
 * les API authentifiées existantes.
 */

/** Canal des livreurs actifs : nouvelles commandes disponibles / mises à jour. */
export const DELIVERY_CHANNEL = "rt:delivery";

/** Canal catalogue : produits et boutiques visibles par tous les comptes connectés. */
export const CATALOG_CHANNEL = "rt:catalog";

/** Canal personnel d'un utilisateur (client, boutique ou livreur). */
export function userChannel(userId: string): string {
  return `rt:user:${userId}`;
}

/** Canal d'un commerce (propriétaire, commandes, positions du livreur). */
export function businessChannel(businessId: string): string {
  return `rt:business:${businessId}`;
}

/** Publie un signal sur un ou plusieurs canaux, sans jamais faire échouer l'appelant. */
export async function publishRealtime(
  channels: string | string[],
  type: string,
): Promise<void> {
  const unique = Array.from(new Set(Array.isArray(channels) ? channels : [channels]));
  if (unique.length === 0) return;
  // Sans Redis prêt, inutile de créer une promesse qui attendrait un socket :
  // les clients se synchronisent via leur revalidation périodique.
  if (!isRedisReady()) return;

  const publishing = Promise.all(
    unique.map((channel) => getRedis().publish(channel, type)),
  ).catch((error: Error) => {
    console.error("[realtime] publish failed:", error.message);
  });

  // Redis indisponible ne doit pas retarder la réponse HTTP.
  await Promise.race([
    publishing,
    new Promise<void>((resolve) => {
      setTimeout(resolve, 1_000);
    }),
  ]);
}
