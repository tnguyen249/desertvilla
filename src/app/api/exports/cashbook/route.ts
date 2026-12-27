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
import { getDaily17hCutoffWindow } from "@/lib/business-day";
import { checkPrivilegedApiAccess } from "@/lib/auth";

function escapeCsv(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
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
    const rawRange = searchParams.get("range");
    const range: "daily17" | "today" | "month" =
      rawRange === "month"
        ? "month"
        : rawRange === "today"
          ? "today"
          : "daily17";
    const todayStr = getTodayVnDateString();
    const cutoff = getDaily17hCutoffWindow(searchParams.get("date"));

    const startAt =
      range === "daily17"
        ? cutoff.windowStart
        : fromZonedTime(
            `${range === "month" ? addDaysToDateString(todayStr, -29) : todayStr}T00:00:00`,
            APP_TIMEZONE
          );
    const endAt =
      range === "daily17"
        ? cutoff.windowEnd
        : fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);
    const timeFilter =
      range === "daily17"
        ? { gte: startAt, lt: endAt }
        : { gte: startAt, lte: endAt };

    const [payments, transactions] = await Promise.all([
      prisma.payment.findMany({
        where: {
          paidAt: timeFilter,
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
        where: { occurredAt: timeFilter },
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
