import { NextRequest, NextResponse } from "next/server";
import { BookingStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BookingError, createBooking } from "@/services/booking.service";
import { createBookingSchema } from "@/lib/validations";
import { writeAuditLog } from "@/lib/audit";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status") as BookingStatus | null;

    const bookings = await prisma.booking.findMany({
      where: statusParam ? { status: statusParam } : undefined,
      include: {
        room: { include: { roomType: true } },
        guest: true,
        extraCharges: true,
        payments: true,
      },
      orderBy: { checkIn: "desc" },
    });

    return NextResponse.json(bookings);
  } catch (error) {
    console.error("Lỗi lấy danh sách đặt phòng:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách đặt phòng." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createBookingSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const booking = await createBooking(parsed.data);
    await writeAuditLog({
      request,
      action: booking.isBackdated ? "BOOKING_CREATE_BACKDATED" : "BOOKING_CREATE",
      entityType: "BOOKING",
      entityId: booking.id,
      summary: `${booking.isBackdated ? "[LÙI NGÀY] " : ""}Tạo đơn ${booking.bookingCode} — Phòng ${booking.room.roomNumber} (${booking.guest.fullName})`,
      newValue: {
        bookingCode: booking.bookingCode,
        roomNumber: booking.room.roomNumber,
        roomPrice: booking.roomPrice,
        totalAmount: booking.totalAmount,
        paidAmount: booking.paidAmount,
        status: booking.status,
        isBackdated: booking.isBackdated,
      },
    });
    return NextResponse.json(booking, { status: 201 });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi tạo đơn đặt phòng:", error);
    return NextResponse.json(
      { error: "Không thể tạo đơn đặt phòng. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
