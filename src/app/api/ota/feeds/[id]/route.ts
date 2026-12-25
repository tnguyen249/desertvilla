import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { validateSafeIcalUrl } from "@/lib/url-safety";
import { writeAuditLog } from "@/lib/audit";

const updateFeedSchema = z.object({
  channel: z.enum(["BOOKING_COM", "AGODA", "AIRBNB", "OTHER"]).optional(),
  label: z.string().trim().nullable().optional(),
  url: z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = updateFeedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    if (parsed.data.url !== undefined) {
      const check = validateSafeIcalUrl(parsed.data.url);
      if (!check.ok) {
        return NextResponse.json(
          { error: check.message ?? "Liên kết iCal không an toàn." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.roomIcalFeed.update({
      where: { id },
      data: {
        ...(parsed.data.channel !== undefined
          ? { channel: parsed.data.channel }
          : {}),
        ...(parsed.data.label !== undefined
          ? { label: parsed.data.label || null }
          : {}),
        ...(parsed.data.url !== undefined ? { url: parsed.data.url } : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
      },
      include: { room: { select: { roomNumber: true } } },
    });

    await writeAuditLog({
      action: "OTA_FEED_UPDATE",
      entityType: "OTA_FEED",
      entityId: updated.id,
      summary: `Cập nhật kênh iCal ${updated.channel} phòng ${updated.room.roomNumber}`,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi cập nhật liên kết iCal:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật liên kết iCal." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const deleted = await prisma.roomIcalFeed.delete({
      where: { id },
      include: { room: { select: { roomNumber: true } } },
    });

    await writeAuditLog({
      action: "OTA_FEED_DELETE",
      entityType: "OTA_FEED",
      entityId: deleted.id,
      summary: `Xóa kênh iCal ${deleted.channel} phòng ${deleted.room.roomNumber}`,
    });

    return NextResponse.json({ message: "Đã xóa liên kết iCal." });
  } catch (error) {
    console.error("Lỗi xóa liên kết iCal:", error);
    return NextResponse.json(
      { error: "Không thể xóa liên kết iCal." },
      { status: 500 }
    );
  }
}
