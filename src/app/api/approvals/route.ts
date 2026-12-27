import { NextRequest, NextResponse } from "next/server";
import { ApprovalStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
import { createApprovalRequestSchema } from "@/lib/validations";
import { writeAuditLog } from "@/lib/audit";

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserRole();
    if (isAuthConfigured() && !user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để xem yêu cầu phê duyệt." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const statusFilter =
      statusParam &&
      Object.values(ApprovalStatus).includes(statusParam as ApprovalStatus)
        ? (statusParam as ApprovalStatus)
        : undefined;

    const where: Prisma.ApprovalRequestWhereInput = {
      ...(statusFilter ? { status: statusFilter } : {}),
      // Nhân viên lễ tân chỉ xem được yêu cầu do chính mình gửi
      ...(user && !isManagerOrAdmin(user.role)
        ? { requestedByEmail: user.email }
        : {}),
    };

    const requests = await prisma.approvalRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ requests });
  } catch (error) {
    console.error("Lỗi tải danh sách yêu cầu phê duyệt:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách yêu cầu phê duyệt." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUserRole();
    if (isAuthConfigured() && !user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để gửi yêu cầu phê duyệt." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = createApprovalRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }

    const created = await prisma.approvalRequest.create({
      data: {
        requestType: parsed.data.requestType,
        status: ApprovalStatus.PENDING_APPROVAL,
        entityType: parsed.data.entityType,
        entityId: parsed.data.entityId ?? null,
        requestedById: user?.id ?? null,
        requestedByEmail: user?.email ?? "staff",
        reason: parsed.data.reason,
        ...(parsed.data.payload
          ? { payload: parsed.data.payload as Prisma.InputJsonValue }
          : {}),
      },
    });

    await writeAuditLog({
      request,
      action: "APPROVAL_REQUEST_CREATE",
      entityType: "APPROVAL_REQUEST",
      entityId: created.id,
      summary: `Gửi yêu cầu phê duyệt (${created.requestType}): ${created.reason}`,
      newValue: {
        requestType: created.requestType,
        entityType: created.entityType,
        entityId: created.entityId,
        reason: created.reason,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Lỗi tạo yêu cầu phê duyệt:", error);
    return NextResponse.json(
      { error: "Không thể gửi yêu cầu phê duyệt." },
      { status: 500 }
    );
  }
}
