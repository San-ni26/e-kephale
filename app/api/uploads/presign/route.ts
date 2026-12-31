import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { getS3Bucket, createPresignedUploadUrl } from "@/lib/s3";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
]);

const bodySchema = z.object({
  fileName: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[\w\-. ]+$/, "Nom de fichier invalide"),
  contentType: z
    .string()
    .refine((value) => ALLOWED_CONTENT_TYPES.has(value), "Type de fichier non autorisé"),
  size: z.number().int().positive().max(MAX_UPLOAD_BYTES),
});

/**
 * Creates a short-lived presigned S3 upload URL for an authenticated user.
 * Demonstrates the security stack: session check, rate limiting, validation,
 * safe object-key generation, persistence and audit logging.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const ipAddress = getClientIp(request.headers);
  const limit = await rateLimit({
    key: `upload-presign:${user.id}`,
    limit: 20,
    windowSeconds: 60,
  });

  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de requêtes" },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Données invalides",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  const { fileName, contentType, size } = parsed.data;
  const extension = fileName.includes(".")
    ? fileName.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10)
    : "bin";
  const objectKey = `uploads/${user.id}/${crypto.randomUUID()}.${extension || "bin"}`;

  const uploadUrl = await createPresignedUploadUrl({
    key: objectKey,
    contentType,
    expiresIn: 300,
  });

  await getPrisma().upload.create({
    data: {
      userId: user.id,
      bucket: getS3Bucket(),
      objectKey,
      fileName,
      mimeType: contentType,
      size,
    },
  });

  await recordAudit({
    userId: user.id,
    action: "upload.presign",
    entity: "upload",
    entityId: objectKey,
    ipAddress,
    userAgent: request.headers.get("user-agent"),
    metadata: { fileName, contentType, size },
  });

  return NextResponse.json(
    { uploadUrl, key: objectKey, expiresIn: 300 },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
