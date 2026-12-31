import "server-only";
import crypto from "node:crypto";

import { getPrisma } from "@/lib/prisma";

/** Alphabet sans caractères ambigus (I, O, 0, 1). */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length: number): string {
  let result = "";
  for (let index = 0; index < length; index += 1) {
    result += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return result;
}

/** Génère un matricule livreur unique de 5 caractères (majuscules/chiffres). */
export async function generateUniqueMatricule(): Promise<string> {
  const prisma = getPrisma();
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const code = randomCode(5);
    const existing = await prisma.deliverer.findUnique({
      where: { matricule: code },
      select: { id: true },
    });
    if (!existing) return code;
  }
  throw new Error("Impossible de générer un matricule unique.");
}

/** Génère une référence de commande unique, ex. `EK-K7M2P9`. */
export async function generateUniqueOrderReference(): Promise<string> {
  const prisma = getPrisma();
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const reference = `EK-${randomCode(6)}`;
    const existing = await prisma.deliveryOrder.findUnique({
      where: { reference },
      select: { id: true },
    });
    if (!existing) return reference;
  }
  throw new Error("Impossible de générer une référence de commande unique.");
}
