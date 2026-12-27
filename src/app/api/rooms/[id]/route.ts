import { NextRequest, NextResponse } from "next/server";
import { AuditSeverity } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

const updateRoomSchema = z.object({
  housekeepingStatus: z
    .enum(["CLEAN", "DIRTY", "INSPECTING", "MAINTENANCE", "OOO"])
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

    const user = await getCurrentUserRole();
    const isMetadataEdit =
      parsed.data.roomNumber !== undefined ||
      parsed.data.zone !== undefined ||
      parsed.data.roomTypeId !== undefined;

    if (isMetadataEdit) {
      if (isAuthConfigured() && !user) {
        return NextResponse.json(
          { error: "Vui lòng đăng nhập để thực hiện thao tác này." },
          { status: 401 }
        );
      }
      if (user && !isManagerOrAdmin(user.role)) {
        return NextResponse.json(
          {
            error:
              "Chỉ Quản lý / Quản trị viên mới được chỉnh sửa thông tin phòng.",
          },
          { status: 403 }
        );
      }
    }

    const existing = await prisma.room.findUnique({
      where: { id },
      select: {
        id: true,
        roomNumber: true,
        housekeepingStatus: true,
        maintenanceNote: true,
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy phòng." },
        { status: 404 }
      );
    }

    const nextStatus = parsed.data.housekeepingStatus;
    const isAbnormalStatus = nextStatus === "MAINTENANCE" || nextStatus === "OOO";
    const effectiveNote =
      parsed.data.maintenanceNote !== undefined
        ? parsed.data.maintenanceNote?.trim() || ""
        : existing.maintenanceNote?.trim() || "";

    if (isAbnormalStatus && !effectiveNote) {
      return NextResponse.json(
        {
          error:
            "Bắt buộc nhập lý do cụ thể khi chuyển phòng sang Bảo trì hoặc Ngừng bán (OOO).",
        },
        { status: 400 }
      );
    }

    const updated = await prisma.room.update({
      where: { id },
      data: {
        ...(nextStatus !== undefined ? { housekeepingStatus: nextStatus } : {}),
        ...(parsed.data.maintenanceNote !== undefined
          ? { maintenanceNote: parsed.data.maintenanceNote || null }
          : {}),
        ...(nextStatus === "CLEAN" && parsed.data.maintenanceNote === undefined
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

    if (isAbnormalStatus && existing.housekeepingStatus !== nextStatus) {
      await writeAuditLog({
        request,
        severity: AuditSeverity.CRITICAL,
        action: nextStatus === "OOO" ? "ROOM_SET_OOO" : "ROOM_SET_MAINTENANCE",
        entityType: "ROOM",
        entityId: updated.id,
        summary: `[CẢNH BÁO CAO] Chuyển phòng ${updated.roomNumber} sang ${nextStatus === "OOO" ? "Ngừng bán (OOO)" : "Bảo trì"} — Lý do: ${effectiveNote}`,
        oldValue: {
          housekeepingStatus: existing.housekeepingStatus,
          maintenanceNote: existing.maintenanceNote,
        },
        newValue: {
          housekeepingStatus: updated.housekeepingStatus,
          maintenanceNote: updated.maintenanceNote,
        },
      });
    } else if (
      nextStatus !== undefined &&
      existing.housekeepingStatus !== nextStatus
    ) {
      await writeAuditLog({
        request,
        severity: AuditSeverity.INFO,
        action: "ROOM_STATUS_UPDATE",
        entityType: "ROOM",
        entityId: updated.id,
        summary: `Chuyển trạng thái phòng ${updated.roomNumber}: ${existing.housekeepingStatus} → ${nextStatus}`,
        oldValue: { housekeepingStatus: existing.housekeepingStatus },
        newValue: { housekeepingStatus: nextStatus },
      });
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi cập nhật phòng:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin phòng." },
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
        { error: "Chỉ Quản lý / Quản trị viên mới được xóa phòng." },
        { status: 403 }
      );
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

    const deleted = await prisma.room.delete({ where: { id } });
    await writeAuditLog({
      request,
      severity: AuditSeverity.CRITICAL,
      action: "ROOM_DELETE",
      entityType: "ROOM",
      entityId: id,
      summary: `Xóa phòng ${deleted.roomNumber}`,
      oldValue: { roomNumber: deleted.roomNumber, zone: deleted.zone },
    });
    return NextResponse.json({ message: "Đã xóa phòng." });
  } catch (error) {
    console.error("Lỗi xóa phòng:", error);
    return NextResponse.json(
      { error: "Không thể xóa phòng." },
      { status: 500 }
    );
  }
}
