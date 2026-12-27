import { NextRequest, NextResponse } from "next/server";
import { ApprovalRequestType, BookingStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  BookingError,
  deleteBooking,
  getBookingById,
  updateBooking,
} from "@/services/booking.service";
import { updateBookingSchema } from "@/lib/validations";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const booking = await getBookingById(id);
    return NextResponse.json(booking);
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi tải chi tiết đặt phòng:", error);
    return NextResponse.json(
      { error: "Không thể tải chi tiết đơn đặt phòng." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = updateBookingSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const existing = await prisma.booking.findUnique({
      where: { id },
      select: {
        id: true,
        bookingCode: true,
        roomId: true,
        roomPrice: true,
        totalAmount: true,
        paidAmount: true,
        status: true,
        notes: true,
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn đặt phòng." },
        { status: 404 }
      );
    }

    const currentUser = await getCurrentUserRole();
    const isRestrictedStaff = currentUser && !isManagerOrAdmin(currentUser.role);

    if (isRestrictedStaff) {
      // Zero-Trust: Chặn lễ tân tự giảm giá phòng -> tự động tạo yêu cầu chờ duyệt
      if (
        parsed.data.roomPrice !== undefined &&
        parsed.data.roomPrice < existing.roomPrice
      ) {
        const approval = await prisma.approvalRequest.create({
          data: {
            requestType: ApprovalRequestType.DISCOUNT,
            entityType: "BOOKING",
            entityId: existing.id,
            requestedById: currentUser.id,
            requestedByEmail: currentUser.email,
            reason: `Đề xuất giảm giá phòng đơn ${existing.bookingCode} từ ${existing.roomPrice.toLocaleString("vi-VN")} ₫ xuống ${parsed.data.roomPrice.toLocaleString("vi-VN")} ₫`,
            payload: {
              oldRoomPrice: existing.roomPrice,
              newRoomPrice: parsed.data.roomPrice,
            },
          },
        });
        await writeAuditLog({
          request,
          action: "APPROVAL_REQUEST_CREATE",
          entityType: "APPROVAL_REQUEST",
          entityId: approval.id,
          summary: `Yêu cầu duyệt giảm giá đơn ${existing.bookingCode}: ${existing.roomPrice.toLocaleString("vi-VN")} ₫ → ${parsed.data.roomPrice.toLocaleString("vi-VN")} ₫`,
          oldValue: { roomPrice: existing.roomPrice },
          newValue: { roomPrice: parsed.data.roomPrice },
        });
        return NextResponse.json(
          {
            error:
              "Nhân viên lễ tân không được tự ý giảm giá phòng. Đã gửi yêu cầu chờ Quản lý phê duyệt.",
            approvalRequestId: approval.id,
            approvalStatus: approval.status,
          },
          { status: 403 }
        );
      }

      // Zero-Trust: Chặn lễ tân tự hủy đơn -> tự động tạo yêu cầu chờ duyệt
      if (
        (parsed.data.status === BookingStatus.CANCELLED ||
          parsed.data.status === BookingStatus.NO_SHOW) &&
        existing.status !== parsed.data.status
      ) {
        const approval = await prisma.approvalRequest.create({
          data: {
            requestType: ApprovalRequestType.CANCEL_BOOKING,
            entityType: "BOOKING",
            entityId: existing.id,
            requestedById: currentUser.id,
            requestedByEmail: currentUser.email,
            reason: `Đề xuất chuyển đơn ${existing.bookingCode} sang trạng thái ${parsed.data.status}`,
            payload: {
              oldStatus: existing.status,
              newStatus: parsed.data.status,
            },
          },
        });
        await writeAuditLog({
          request,
          action: "APPROVAL_REQUEST_CREATE",
          entityType: "APPROVAL_REQUEST",
          entityId: approval.id,
          summary: `Yêu cầu duyệt hủy đơn ${existing.bookingCode} (${existing.status} → ${parsed.data.status})`,
          oldValue: { status: existing.status },
          newValue: { status: parsed.data.status },
        });
        return NextResponse.json(
          {
            error:
              "Nhân viên lễ tân không được tự ý hủy đơn đặt phòng. Đã gửi yêu cầu chờ Quản lý phê duyệt.",
            approvalRequestId: approval.id,
            approvalStatus: approval.status,
          },
          { status: 403 }
        );
      }
    }

    const updated = await updateBooking(id, parsed.data);
    const paymentNote = parsed.data.checkInPayment
      ? ` + Thu khi nhận phòng ${parsed.data.checkInPayment.amount.toLocaleString("vi-VN")} ₫ (${parsed.data.checkInPayment.method})`
      : "";
    await writeAuditLog({
      request,
      action: parsed.data.checkInPayment
        ? "BOOKING_CHECKIN_PAY"
        : "BOOKING_UPDATE",
      entityType: "BOOKING",
      entityId: updated.id,
      summary: `Cập nhật đơn ${updated.bookingCode} — Phòng ${updated.room.roomNumber} (${updated.status})${paymentNote}`,
      oldValue: {
        roomId: existing.roomId,
        roomPrice: existing.roomPrice,
        totalAmount: existing.totalAmount,
        paidAmount: existing.paidAmount,
        status: existing.status,
      },
      newValue: {
        roomId: updated.roomId,
        roomPrice: updated.roomPrice,
        totalAmount: updated.totalAmount,
        paidAmount: updated.paidAmount,
        status: updated.status,
      },
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi cập nhật đặt phòng:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật đơn đặt phòng. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const currentUser = await getCurrentUserRole();
    if (isAuthConfigured() && !currentUser) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để thực hiện thao tác này." },
        { status: 401 }
      );
    }
    if (currentUser && !isManagerOrAdmin(currentUser.role)) {
      return NextResponse.json(
        {
          error:
            "Lễ tân không được xóa vĩnh viễn đơn đặt phòng. Vui lòng gửi yêu cầu hủy phòng chờ Quản lý duyệt.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;
    const existing = await prisma.booking.findUnique({
      where: { id },
      select: {
        id: true,
        bookingCode: true,
        roomId: true,
        totalAmount: true,
        paidAmount: true,
        status: true,
      },
    });
    await deleteBooking(id);
    await writeAuditLog({
      request,
      action: "BOOKING_DELETE",
      entityType: "BOOKING",
      entityId: id,
      summary: `Xóa vĩnh viễn đơn đặt phòng ${existing?.bookingCode ?? id}`,
      oldValue: existing ?? null,
    });
    return NextResponse.json({ message: "Đã xóa đơn đặt phòng." });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi xóa đặt phòng:", error);
    return NextResponse.json(
      { error: "Không thể xóa đơn đặt phòng." },
      { status: 500 }
    );
  }
}
