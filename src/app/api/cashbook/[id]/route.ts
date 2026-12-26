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

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    if (isAuthConfigured()) {
      const user = await getCurrentUserRole();
      if (!user || !isManagerOrAdmin(user.role)) {
        return NextResponse.json(
          { error: "Chỉ Quản lý / Quản trị viên mới được xóa phiếu Thu – Chi." },
          { status: 403 }
        );
      }
    }

    const { id } = await params;
    const deleted = await prisma.cashTransaction.delete({ where: { id } });
    await writeAuditLog({
      action: "CASH_DELETE",
      entityType: "CASH_TRANSACTION",
      entityId: deleted.id,
      summary: `Xóa phiếu ${deleted.direction === "INCOME" ? "thu" : "chi"} "${deleted.category}" (${deleted.amount.toLocaleString("vi-VN")} ₫)`,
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
