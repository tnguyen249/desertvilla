import { AuditSeverity, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUserRole } from "@/lib/auth";

export interface AuditLogInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  severity?: AuditSeverity;
  oldValue?: Prisma.InputJsonValue | null;
  newValue?: Prisma.InputJsonValue | null;
  metadata?: Prisma.InputJsonValue;
  userId?: string | null;
  actorEmail?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  request?: Request;
}

export function extractRequestMeta(request?: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  if (!request) {
    return { ipAddress: null, userAgent: null };
  }
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ipAddress = forwarded
    ? forwarded.split(",")[0]?.trim() || null
    : realIp?.trim() || null;
  const userAgent = request.headers.get("user-agent")?.slice(0, 300) || null;
  return { ipAddress, userAgent };
}

/**
 * Ghi nhật ký thao tác (Audit Log) bất biến — chỉ hỗ trợ INSERT, không bao giờ cập nhật hoặc xóa.
 * An toàn: không làm gián đoạn luồng nghiệp vụ chính nếu lỗi ghi log.
 */
export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  try {
    let actorEmail = input.actorEmail;
    let userId = input.userId ?? null;

    if (!actorEmail || !userId) {
      const currentUser = await getCurrentUserRole();
      if (!actorEmail) {
        actorEmail = currentUser?.email ?? "system";
      }
      if (!userId && currentUser?.id) {
        userId = currentUser.id;
      }
    }

    const meta = extractRequestMeta(input.request);

    await prisma.auditLog.create({
      data: {
        userId,
        actorEmail,
        severity: input.severity ?? AuditSeverity.INFO,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
        ...(input.oldValue !== undefined && input.oldValue !== null
          ? { oldValue: input.oldValue }
          : {}),
        ...(input.newValue !== undefined && input.newValue !== null
          ? { newValue: input.newValue }
          : {}),
        ipAddress: input.ipAddress ?? meta.ipAddress,
        userAgent: input.userAgent ?? meta.userAgent,
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
      },
    });
  } catch (err) {
    console.warn("Không thể ghi nhật ký thao tác (AuditLog):", err);
  }
}
