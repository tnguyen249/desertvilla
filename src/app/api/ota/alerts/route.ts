import { NextRequest, NextResponse } from "next/server";
import { SyncStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const includeResolved = searchParams.get("includeResolved") === "1";

    const alerts = await prisma.syncLog.findMany({
      where: {
        status: SyncStatus.OVERBOOKING_ALERT,
        ...(includeResolved ? {} : { resolvedAt: null }),
      },
      include: { room: { select: { roomNumber: true } } },
      orderBy: { syncedAt: "desc" },
      take: 25,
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
