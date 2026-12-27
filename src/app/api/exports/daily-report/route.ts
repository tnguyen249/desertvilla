import { NextRequest, NextResponse } from "next/server";
import { BookingStatus, PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BOOKING_SOURCE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/format";
import { getDaily17hCutoffWindow } from "@/lib/business-day";
import { checkPrivilegedApiAccess } from "@/lib/auth";

function csvEscape(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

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
    const cutoff = getDaily17hCutoffWindow(searchParams.get("date"));

    const payments = await prisma.payment.findMany({
      where: {
        paidAt: { gte: cutoff.windowStart, lt: cutoff.windowEnd },
        booking: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
        },
      },
      include: {
        booking: {
          select: {
            bookingCode: true,
            source: true,
            totalAmount: true,
            paidAmount: true,
            room: {
              select: {
                roomNumber: true,
                roomType: { select: { name: true } },
              },
            },
            guest: { select: { fullName: true } },
          },
        },
      },
      orderBy: { paidAt: "asc" },
    });

    const byMethod: Record<PaymentMethod, number> = {
      CASH: 0,
      BANK_TRANSFER: 0,
      CARD: 0,
      OTA_COLLECT: 0,
    };
    let grandTotal = 0;

    const lines: string[] = [
      [
        "Báo cáo doanh thu phòng chốt 17:00",
        `Chu kỳ: ${cutoff.windowStartLabel} -> ${cutoff.windowEndLabel}`,
      ]
        .map(csvEscape)
        .join(","),
      "",
      [
        "Thời gian thu",
        "Mã đơn",
        "Phòng",
        "Hạng phòng",
        "Khách lưu trú",
        "Nguồn đặt",
        "Phương thức",
        "Số tiền thu (VNĐ)",
        "Còn lại của đơn (VNĐ)",
        "Ghi chú",
      ]
        .map(csvEscape)
        .join(","),
    ];

    for (const p of payments) {
      byMethod[p.method] += p.amount;
      grandTotal += p.amount;
      const remaining = Math.max(
        0,
        p.booking.totalAmount - p.booking.paidAmount
      );
      lines.push(
        [
          formatDateTime(p.paidAt),
          p.booking.bookingCode,
          p.booking.room.roomNumber,
          p.booking.room.roomType.name,
          p.booking.guest.fullName,
          BOOKING_SOURCE_LABELS[p.booking.source],
          PAYMENT_METHOD_LABELS[p.method],
          p.amount,
          remaining,
          p.note ?? "",
        ]
          .map(csvEscape)
          .join(",")
      );
    }

    lines.push("");
    lines.push(
      ["TỔNG THỰC THU TIỀN PHÒNG (VNĐ)", grandTotal].map(csvEscape).join(",")
    );
    (Object.keys(byMethod) as PaymentMethod[]).forEach((method) => {
      lines.push(
        [` - ${PAYMENT_METHOD_LABELS[method]}`, byMethod[method]]
          .map(csvEscape)
          .join(",")
      );
    });

    const csv = "\uFEFF" + lines.join("\r\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bao-cao-chot-17h-${cutoff.reportDateStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Lỗi xuất CSV báo cáo chốt 17:00:", error);
    return NextResponse.json(
      { error: "Không thể xuất file báo cáo chốt 17:00." },
      { status: 500 }
    );
  }
}
