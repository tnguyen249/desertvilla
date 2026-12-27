import { NextRequest, NextResponse } from "next/server";
import {
  ApprovalRequestType,
  ApprovalStatus,
  AuditSeverity,
  UserRole,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
import { reviewApprovalRequestSchema } from "@/lib/validations";
import { writeAuditLog } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await getCurrentUserRole();
    if (isAuthConfigured() && !user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để thực hiện thao tác này." },
        { status: 401 }
      );
    }
    if (user && !isManagerOrAdmin(user.role)) {
      return NextResponse.json(
        { error: "Chỉ Quản lý / Quản trị viên mới được duyệt hoặc từ chối yêu cầu." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = reviewApprovalRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu duyệt không hợp lệ." },
        { status: 400 }
      );
    }

    const existing = await prisma.approvalRequest.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy yêu cầu phê duyệt." },
        { status: 404 }
      );
    }
    if (existing.status !== ApprovalStatus.PENDING_APPROVAL) {
      return NextResponse.json(
        { error: "Yêu cầu này đã được xử lý trước đó." },
        { status: 409 }
      );
    }

    // Mục 3: Chỉ ADMIN (chủ khách sạn) mới được duyệt REFUND (hoàn tiền) hoặc DEBT_APPROVAL (ghi nợ)
    const isAdminOnlyRequest =
      existing.requestType === ApprovalRequestType.REFUND ||
      existing.requestType === ApprovalRequestType.DEBT_APPROVAL;
    if (isAdminOnlyRequest && user && user.role !== UserRole.ADMIN) {
      return NextResponse.json(
        {
          error:
            "Chỉ Quản trị viên (ADMIN) mới được phê duyệt yêu cầu hoàn tiền hoặc ghi nợ.",
        },
        { status: 403 }
      );
    }

    const updated = await prisma.approvalRequest.update({
      where: { id },
      data: {
        status: parsed.data.decision,
        reviewedById: user?.id ?? null,
        reviewedByEmail: user?.email ?? "admin",
        reviewNote: parsed.data.reviewNote || null,
        reviewedAt: new Date(),
      },
    });

    await writeAuditLog({
      request,
      severity: isAdminOnlyRequest ? AuditSeverity.CRITICAL : AuditSeverity.WARN,
      action:
        parsed.data.decision === "APPROVED"
          ? "APPROVAL_REQUEST_APPROVED"
          : "APPROVAL_REQUEST_REJECTED",
      entityType: "APPROVAL_REQUEST",
      entityId: updated.id,
      summary: `${parsed.data.decision === "APPROVED" ? "Đã duyệt" : "Đã từ chối"} yêu cầu ${updated.requestType} từ ${updated.requestedByEmail}`,
      oldValue: { status: existing.status },
      newValue: {
        status: updated.status,
        reviewNote: updated.reviewNote,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi xử lý yêu cầu phê duyệt:", error);
    return NextResponse.json(
      { error: "Không thể xử lý yêu cầu phê duyệt." },
      { status: 500 }
    );
  }
}
