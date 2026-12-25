import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserRole } from "@/lib/auth";

export interface AuditLogInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
  actorEmail?: string;
}

/**
 * Ghi nhật ký thao tác (Audit Log) an toàn — không làm gián đoạn luồng nghiệp vụ chính nếu lỗi.
 */
export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  try {
    let actorEmail = input.actorEmail;
    if (!actorEmail) {
      const currentUser = await getCurrentUserRole();
      actorEmail = currentUser?.email ?? "system";
    }

    await prisma.auditLog.create({
      data: {
        actorEmail,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
      },
    });
  } catch (err) {
    console.warn("Không thể ghi nhật ký thao tác (AuditLog):", err);
  }
}
