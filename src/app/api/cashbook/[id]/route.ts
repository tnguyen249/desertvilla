import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";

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
    await prisma.cashTransaction.delete({ where: { id } });
    return NextResponse.json({ message: "Đã xóa phiếu Thu – Chi." });
  } catch (error) {
    console.error("Lỗi xóa phiếu Thu – Chi:", error);
    return NextResponse.json(
      { error: "Không thể xóa phiếu Thu – Chi." },
      { status: 500 }
    );
  }
}
