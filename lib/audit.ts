import "server-only";
import { getPrisma } from "@/lib/prisma";

export interface AuditInput {
  userId?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Writes an audit log entry. Failures are logged but never thrown so they
 * cannot break the calling business operation.
 */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await getPrisma().auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        metadata: (input.metadata ?? undefined) as never,
      },
    });
  } catch (error) {
    console.error("[audit] failed to write audit log:", (error as Error).message);
  }
}
