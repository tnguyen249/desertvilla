import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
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
        { error: "Chỉ Quản lý / Quản trị viên mới được xóa phiếu Thu – Chi." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const deleted = await prisma.cashTransaction.delete({ where: { id } });
    await writeAuditLog({
      request,
      action: "CASH_DELETE",
      entityType: "CASH_TRANSACTION",
      entityId: deleted.id,
      summary: `Xóa phiếu ${deleted.direction === "INCOME" ? "thu" : "chi"} "${deleted.category}" (${deleted.amount.toLocaleString("vi-VN")} ₫)`,
      oldValue: {
        direction: deleted.direction,
        category: deleted.category,
        amount: deleted.amount,
        method: deleted.method,
        isBackdated: deleted.isBackdated,
      },
    });
    return NextResponse.json({ message: "Đã xóa phiếu Thu – Chi." });
  } catch (error) {
    console.error("Lỗi xóa phiếu Thu – Chi:", error);
    return NextResponse.json(
      { error: "Không thể xóa phiếu Thu – Chi." },
      { status: 500 }
    );
  }
}
