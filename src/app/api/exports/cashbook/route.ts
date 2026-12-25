import { NextRequest, NextResponse } from "next/server";
import { BookingStatus } from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, formatDateTime } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/lib/constants";
import {
  addDaysToDateString,
  getTodayVnDateString,
} from "@/services/booking.service";

function escapeCsv(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") === "month" ? "month" : "today";
    const todayStr = getTodayVnDateString();
    const startStr =
      range === "month" ? addDaysToDateString(todayStr, -29) : todayStr;
    const startAt = fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
    const endAt = fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);

    const [payments, transactions] = await Promise.all([
      prisma.payment.findMany({
        where: {
          paidAt: { gte: startAt, lte: endAt },
          booking: {
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
        },
        include: {
          booking: {
            select: {
              bookingCode: true,
              room: { select: { roomNumber: true } },
              guest: { select: { fullName: true } },
            },
          },
        },
        orderBy: { paidAt: "asc" },
      }),
      prisma.cashTransaction.findMany({
        where: { occurredAt: { gte: startAt, lte: endAt } },
        orderBy: { occurredAt: "asc" },
      }),
    ]);

    const rows: string[][] = [
      ["Thời gian", "Loại", "Danh mục / Mã đơn", "Số tiền (VNĐ)", "Hình thức", "Ghi chú"],
    ];

    for (const p of payments) {
      rows.push([
        formatDateTime(p.paidAt),
        "Thu tiền phòng",
        `${p.booking.bookingCode} - P.${p.booking.room.roomNumber} (${p.booking.guest.fullName})`,
        String(p.amount),
        PAYMENT_METHOD_LABELS[p.method],
        p.note ?? "",
      ]);
    }

    for (const t of transactions) {
      rows.push([
        formatDateTime(t.occurredAt),
        t.direction === "INCOME" ? "Thu khác" : "Chi vận hành",
        t.category,
        String(t.direction === "INCOME" ? t.amount : -t.amount),
        PAYMENT_METHOD_LABELS[t.method],
        t.note ?? "",
      ]);
    }

    // UTF-8 BOM để Microsoft Excel hiển thị đúng dấu tiếng Việt
    const csv = "\uFEFF" + rows.map((r) => r.map(escapeCsv).join(",")).join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="so-thu-chi-desertvilla-${todayStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Lỗi xuất CSV sổ Thu – Chi:", error);
    return NextResponse.json(
      { error: "Không thể xuất file sổ Thu – Chi." },
      { status: 500 }
    );
  }
}
