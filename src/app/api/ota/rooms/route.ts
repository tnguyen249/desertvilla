import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPrivilegedApiAccess } from "@/lib/auth";

export async function GET() {
  const access = await checkPrivilegedApiAccess();
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status }
    );
  }
  try {
    const [rooms, logs] = await Promise.all([
      prisma.room.findMany({
        include: {
          roomType: true,
          icalFeeds: { orderBy: { createdAt: "asc" } },
        },
        orderBy: [{ zone: "asc" }, { roomNumber: "asc" }],
      }),
      prisma.syncLog.findMany({
        include: { room: { select: { roomNumber: true } } },
        orderBy: { syncedAt: "desc" },
        take: 30,
      }),
    ]);

    return NextResponse.json({ rooms, logs });
  } catch (error) {
    console.error("Lỗi tải cấu hình OTA:", error);
    return NextResponse.json(
      { error: "Không thể tải cấu hình đồng bộ OTA." },
      { status: 500 }
    );
  }
}
