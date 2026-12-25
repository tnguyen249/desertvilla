import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";

const updateRoomSchema = z.object({
  housekeepingStatus: z
    .enum(["CLEAN", "DIRTY", "INSPECTING", "MAINTENANCE"])
    .optional(),
  maintenanceNote: z.string().trim().nullable().optional(),
  roomNumber: z.string().trim().min(1).optional(),
  zone: z.string().trim().min(1).optional(),
  roomTypeId: z.string().min(1).optional(),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = updateRoomSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật phòng không hợp lệ." },
        { status: 400 }
      );
    }

    const isMetadataEdit =
      parsed.data.roomNumber !== undefined ||
      parsed.data.zone !== undefined ||
      parsed.data.roomTypeId !== undefined;

    if (isMetadataEdit && isAuthConfigured()) {
      const user = await getCurrentUserRole();
      if (!user || !isManagerOrAdmin(user.role)) {
        return NextResponse.json(
          { error: "Chỉ Quản lý / Quản trị viên mới được chỉnh sửa thông tin phòng." },
          { status: 403 }
        );
      }
    }

    const updated = await prisma.room.update({
      where: { id },
      data: {
        ...(parsed.data.housekeepingStatus !== undefined
          ? { housekeepingStatus: parsed.data.housekeepingStatus }
          : {}),
        ...(parsed.data.maintenanceNote !== undefined
          ? { maintenanceNote: parsed.data.maintenanceNote || null }
          : {}),
        ...(parsed.data.housekeepingStatus === "CLEAN" &&
        parsed.data.maintenanceNote === undefined
          ? { maintenanceNote: null }
          : {}),
        ...(parsed.data.roomNumber !== undefined
          ? { roomNumber: parsed.data.roomNumber }
          : {}),
        ...(parsed.data.zone !== undefined ? { zone: parsed.data.zone } : {}),
        ...(parsed.data.roomTypeId !== undefined
          ? { roomTypeId: parsed.data.roomTypeId }
          : {}),
      },
      include: { roomType: true },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi cập nhật phòng:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin phòng." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    if (isAuthConfigured()) {
      const user = await getCurrentUserRole();
      if (!user || !isManagerOrAdmin(user.role)) {
        return NextResponse.json(
          { error: "Chỉ Quản lý / Quản trị viên mới được xóa phòng." },
          { status: 403 }
        );
      }
    }

    const { id } = await params;
    const bookingCount = await prisma.booking.count({ where: { roomId: id } });
    if (bookingCount > 0) {
      return NextResponse.json(
        {
          error: `Không thể xóa phòng này vì đã có ${bookingCount} đơn đặt phòng liên quan.`,
        },
        { status: 409 }
      );
    }

    await prisma.room.delete({ where: { id } });
    return NextResponse.json({ message: "Đã xóa phòng." });
  } catch (error) {
    console.error("Lỗi xóa phòng:", error);
    return NextResponse.json(
      { error: "Không thể xóa phòng." },
      { status: 500 }
    );
  }
}
