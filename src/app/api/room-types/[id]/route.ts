import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { roomTypeSchema } from "@/lib/validations";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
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
        { error: "Chỉ Quản lý / Quản trị viên mới được sửa giá phòng niêm yết." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = roomTypeSchema.partial().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu hạng phòng không hợp lệ." },
        { status: 400 }
      );
    }

    const oldRoomType = await prisma.roomType.findUnique({
      where: { id },
      select: { name: true, basePrice: true, weekendPrice: true, maxGuests: true },
    });

    const updated = await prisma.roomType.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.basePrice !== undefined
          ? { basePrice: parsed.data.basePrice }
          : {}),
        ...(parsed.data.weekendPrice !== undefined
          ? { weekendPrice: parsed.data.weekendPrice ?? null }
          : {}),
        ...(parsed.data.maxGuests !== undefined
          ? { maxGuests: parsed.data.maxGuests }
          : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
      },
      include: { _count: { select: { rooms: true } } },
    });
    await writeAuditLog({
      request,
      action: "ROOM_TYPE_UPDATE",
      entityType: "ROOM",
      entityId: updated.id,
      summary: `Cập nhật giá niêm yết hạng phòng "${updated.name}" (${updated.basePrice.toLocaleString("vi-VN")} ₫/đêm)`,
      oldValue: oldRoomType ?? null,
      newValue: {
        name: updated.name,
        basePrice: updated.basePrice,
        weekendPrice: updated.weekendPrice,
        maxGuests: updated.maxGuests,
      },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi cập nhật hạng phòng:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật hạng phòng." },
      { status: 500 }
    );
  }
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
        { error: "Chỉ Quản lý / Quản trị viên mới được xóa hạng phòng." },
        { status: 403 }
      );
    }

    const { id } = await params;
    const count = await prisma.room.count({ where: { roomTypeId: id } });
    if (count > 0) {
      return NextResponse.json(
        {
          error: `Không thể xóa hạng phòng này vì còn ${count} phòng đang sử dụng.`,
        },
        { status: 409 }
      );
    }
    const deleted = await prisma.roomType.delete({ where: { id } });
    await writeAuditLog({
      request,
      action: "ROOM_TYPE_DELETE",
      entityType: "ROOM",
      entityId: id,
      summary: `Xóa hạng phòng "${deleted.name}"`,
      oldValue: { name: deleted.name, basePrice: deleted.basePrice },
    });
    return NextResponse.json({ message: "Đã xóa hạng phòng." });
  } catch (error) {
    console.error("Lỗi xóa hạng phòng:", error);
    return NextResponse.json(
      { error: "Không thể xóa hạng phòng." },
      { status: 500 }
    );
  }
}
