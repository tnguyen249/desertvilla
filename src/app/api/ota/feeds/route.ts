import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { validateSafeIcalUrl } from "@/lib/url-safety";
import { writeAuditLog } from "@/lib/audit";
import { checkPrivilegedApiAccess } from "@/lib/auth";

const createFeedSchema = z.object({
  roomId: z.string().min(1, "Vui lòng chọn phòng."),
  channel: z.enum(["BOOKING_COM", "AGODA", "AIRBNB", "OTHER"]).default("BOOKING_COM"),
  label: z.string().trim().optional().nullable(),
  url: z.string().trim().min(1, "Vui lòng nhập đường dẫn iCal."),
});

export async function GET(request: NextRequest) {
  const access = await checkPrivilegedApiAccess();
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status }
    );
  }
  try {
    const { searchParams } = new URL(request.url);
    const roomId = searchParams.get("roomId");

    const feeds = await prisma.roomIcalFeed.findMany({
      where: roomId ? { roomId } : undefined,
      include: { room: { select: { roomNumber: true, zone: true } } },
      orderBy: [{ room: { roomNumber: "asc" } }, { createdAt: "asc" }],
    });

    return NextResponse.json(feeds);
  } catch (error) {
    console.error("Lỗi tải danh sách kênh iCal:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách liên kết iCal." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await checkPrivilegedApiAccess();
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status }
    );
  }
  try {
    const body = await request.json();
    const parsed = createFeedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const check = validateSafeIcalUrl(parsed.data.url);
    if (!check.ok) {
      return NextResponse.json(
        { error: check.message ?? "Liên kết iCal không an toàn." },
        { status: 400 }
      );
    }

    const created = await prisma.roomIcalFeed.create({
      data: {
        roomId: parsed.data.roomId,
        channel: parsed.data.channel,
        label: parsed.data.label || null,
        url: parsed.data.url,
      },
      include: { room: { select: { roomNumber: true } } },
    });

    await writeAuditLog({
      action: "OTA_FEED_CREATE",
      entityType: "OTA_FEED",
      entityId: created.id,
      summary: `Thêm kênh iCal ${created.channel} cho phòng ${created.room.roomNumber}`,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Lỗi thêm liên kết iCal đa kênh:", error);
    return NextResponse.json(
      { error: "Không thể thêm liên kết iCal." },
      { status: 500 }
    );
  }
}
