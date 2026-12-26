import { NextRequest, NextResponse } from "next/server";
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

    const updated = await updateBooking(id, parsed.data);
    const paymentNote = parsed.data.checkInPayment
      ? ` + Thu khi nhận phòng ${parsed.data.checkInPayment.amount.toLocaleString("vi-VN")} ₫ (${parsed.data.checkInPayment.method})`
      : "";
    await writeAuditLog({
      action: parsed.data.checkInPayment ? "BOOKING_CHECKIN_PAY" : "BOOKING_UPDATE",
      entityType: "BOOKING",
      entityId: updated.id,
      summary: `Cập nhật đơn ${updated.bookingCode} — Phòng ${updated.room.roomNumber} (${updated.status})${paymentNote}`,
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

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    if (isAuthConfigured()) {
      const currentUser = await getCurrentUserRole();
      if (!currentUser) {
        return NextResponse.json(
          { error: "Vui lòng đăng nhập để thực hiện thao tác này." },
          { status: 401 }
        );
      }
      if (!isManagerOrAdmin(currentUser.role)) {
        return NextResponse.json(
          {
            error:
              "Lễ tân không được xóa vĩnh viễn đơn đặt phòng. Vui lòng dùng chức năng Hủy phòng.",
          },
          { status: 403 }
        );
      }
    }

    const { id } = await params;
    await deleteBooking(id);
    await writeAuditLog({
      action: "BOOKING_DELETE",
      entityType: "BOOKING",
      entityId: id,
      summary: `Xóa vĩnh viễn đơn đặt phòng ID: ${id}`,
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
