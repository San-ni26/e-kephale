import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { phoneMatchesQuery, phoneSearchDigits } from "@/lib/validation";

/**
 * GET /api/users/search?q=<numéro> — trouve un compte utilisateur actif par
 * son numéro de téléphone (au moins 7 chiffres, avec ou sans indicatif).
 * La recherche par nom est volontairement réservée aux commerces.
 */
export async function GET(request: Request) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limit = await rateLimit({
    key: `user-search:${auth.user.id}`,
    limit: 30,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de recherches. Patientez un instant." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const query = new URL(request.url).searchParams.get("q") ?? "";
  const digits = phoneSearchDigits(query);
  if (!digits) {
    return jsonWithEtag(request, { users: [] });
  }

  const rows = await getPrisma().user.findMany({
    where: {
      isActive: true,
      id: { not: auth.user.id },
      phone: { endsWith: digits },
    },
    orderBy: { name: "asc" },
    take: 10,
    select: { id: true, name: true, phone: true },
  });

  return jsonWithEtag(request, {
    users: rows
      .filter((row) => phoneMatchesQuery(row.phone, query))
      .map((row) => ({
        id: row.id,
        name: row.name ?? "Utilisateur",
        phone: row.phone,
      })),
  });
}
