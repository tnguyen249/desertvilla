import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserRole } from "@/lib/auth";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const currentUser = await getCurrentUserRole();

    const existing = await prisma.syncLog.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy cảnh báo cần xử lý." },
        { status: 404 }
      );
    }

    const updated = await prisma.syncLog.update({
      where: { id },
      data: {
        resolvedAt: new Date(),
        resolvedBy: currentUser?.email ?? "staff",
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi đánh dấu đã xử lý cảnh báo:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật trạng thái cảnh báo." },
      { status: 500 }
    );
  }
}
