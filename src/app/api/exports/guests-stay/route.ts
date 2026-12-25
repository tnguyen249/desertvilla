import { NextResponse } from "next/server";
import { BookingStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDate, formatDateTime } from "@/lib/format";
import { BOOKING_STATUS_LABELS } from "@/lib/constants";
import { getTodayVnDateString } from "@/services/booking.service";

function escapeCsv(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Xuất bảng kê lưu trú (phục vụ khai báo tạm trú công an / đối chiếu lễ tân).
 */
export async function GET() {
  try {
    const todayStr = getTodayVnDateString();
    const bookings = await prisma.booking.findMany({
      where: {
        status: { in: [BookingStatus.CHECKED_IN, BookingStatus.CONFIRMED] },
      },
      include: {
        room: { select: { roomNumber: true, zone: true } },
        guest: true,
      },
      orderBy: [{ room: { roomNumber: "asc" } }, { checkIn: "asc" }],
    });

    const rows: string[][] = [
      [
        "Mã đặt phòng",
        "Số phòng",
        "Khu vực",
        "Họ và tên khách",
        "CCCD / Hộ chiếu",
        "Quốc tịch",
        "Số điện thoại",
        "Ngày nhận phòng",
        "Ngày trả phòng",
        "Người lớn",
        "Trẻ em",
        "Trạng thái",
      ],
    ];

    for (const b of bookings) {
      rows.push([
        b.bookingCode,
        b.room.roomNumber,
        b.room.zone,
        b.guest.fullName,
        b.guest.idNumber ?? "",
        b.guest.nationality,
        b.guest.phone ?? "",
        formatDateTime(b.checkIn),
        formatDate(b.checkOut),
        String(b.adults),
        String(b.children),
        BOOKING_STATUS_LABELS[b.status],
      ]);
    }

    const csv = "\uFEFF" + rows.map((r) => r.map(escapeCsv).join(",")).join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bang-ke-luu-tru-desertvilla-${todayStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Lỗi xuất bảng kê lưu trú:", error);
    return NextResponse.json(
      { error: "Không thể xuất bảng kê lưu trú." },
      { status: 500 }
    );
  }
}
