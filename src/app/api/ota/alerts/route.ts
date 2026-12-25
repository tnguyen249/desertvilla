import { NextResponse } from "next/server";
import { SyncStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const alerts = await prisma.syncLog.findMany({
      where: { status: SyncStatus.OVERBOOKING_ALERT },
      include: { room: { select: { roomNumber: true } } },
      orderBy: { syncedAt: "desc" },
      take: 15,
    });

    return NextResponse.json({
      count: alerts.length,
      alerts,
    });
  } catch (error) {
    console.error("Lỗi tải cảnh báo đặt trùng:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách cảnh báo đặt trùng." },
      { status: 500 }
    );
  }
}
