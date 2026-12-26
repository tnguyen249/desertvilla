import { NextRequest, NextResponse } from "next/server";
import { BookingStatus, PaymentMethod } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, formatDate, formatDateTime } from "@/lib/format";
import {
  BOOKING_SOURCE_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/constants";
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
    const rawRange = searchParams.get("range");
    const range: "day" | "week" | "month" =
      rawRange === "day" ? "day" : rawRange === "month" ? "month" : "week";
    const totalDays = range === "day" ? 1 : range === "month" ? 30 : 7;

    const todayStr = getTodayVnDateString();
    const startStr = addDaysToDateString(todayStr, -(totalDays - 1));
    const startAt = fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
    const endAt = fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);

    const rangeLabel =
      range === "day"
        ? `Theo ngày (${formatDate(startAt)})`
        : range === "week"
          ? `7 ngày (${formatDate(startAt)} – ${formatDate(endAt)})`
          : `30 ngày (${formatDate(startAt)} – ${formatDate(endAt)})`;

    const payments = await prisma.payment.findMany({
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
            checkIn: true,
            checkOut: true,
            source: true,
            room: { select: { roomNumber: true } },
            guest: { select: { fullName: true } },
          },
        },
      },
      orderBy: { paidAt: "asc" },
    });

    const totalsByMethod: Record<PaymentMethod, number> = {
      CASH: 0,
      BANK_TRANSFER: 0,
      CARD: 0,
      OTA_COLLECT: 0,
    };

    const dailyMap = new Map<
      string,
      {
        paymentCount: number;
        cash: number;
        bankTransfer: number;
        card: number;
        otaCollect: number;
        total: number;
      }
    >();

    for (let i = 0; i < totalDays; i++) {
      const dStr = addDaysToDateString(startStr, i);
      dailyMap.set(dStr, {
        paymentCount: 0,
        cash: 0,
        bankTransfer: 0,
        card: 0,
        otaCollect: 0,
        total: 0,
      });
    }

    let grandTotal = 0;
    for (const p of payments) {
      totalsByMethod[p.method] += p.amount;
      grandTotal += p.amount;

      const dStr = formatInTimeZone(p.paidAt, APP_TIMEZONE, "yyyy-MM-dd");
      const entry = dailyMap.get(dStr) ?? {
        paymentCount: 0,
        cash: 0,
        bankTransfer: 0,
        card: 0,
        otaCollect: 0,
        total: 0,
      };
      entry.paymentCount += 1;
      entry.total += p.amount;
      if (p.method === PaymentMethod.CASH) entry.cash += p.amount;
      else if (p.method === PaymentMethod.BANK_TRANSFER)
        entry.bankTransfer += p.amount;
      else if (p.method === PaymentMethod.CARD) entry.card += p.amount;
      else if (p.method === PaymentMethod.OTA_COLLECT)
        entry.otaCollect += p.amount;
      dailyMap.set(dStr, entry);
    }

    const rows: string[][] = [
      ["BÁO CÁO DOANH THU TIỀN PHÒNG DESERTVILLA"],
      ["Kỳ báo cáo", rangeLabel],
      ["Ghi chú nghiệp vụ", "Thực thu theo ngày thanh toán (khách thanh toán trước khi nhận phòng)"],
      [],
      ["TỔNG HỢP THEO NGÀY"],
      [
        "Ngày",
        "Số giao dịch",
        "Tiền mặt (VNĐ)",
        "Chuyển khoản (VNĐ)",
        "Thẻ (VNĐ)",
        "Thu hộ OTA (VNĐ)",
        "Tổng thực thu (VNĐ)",
      ],
    ];

    for (let i = 0; i < totalDays; i++) {
      const dStr = addDaysToDateString(startStr, i);
      const entry = dailyMap.get(dStr)!;
      const [y, m, d] = dStr.split("-");
      rows.push([
        `${d}/${m}/${y}`,
        String(entry.paymentCount),
        String(entry.cash),
        String(entry.bankTransfer),
        String(entry.card),
        String(entry.otaCollect),
        String(entry.total),
      ]);
    }

    rows.push([
      "TỔNG CỘNG",
      String(payments.length),
      String(totalsByMethod.CASH),
      String(totalsByMethod.BANK_TRANSFER),
      String(totalsByMethod.CARD),
      String(totalsByMethod.OTA_COLLECT),
      String(grandTotal),
    ]);

    rows.push([]);
    rows.push(["CHI TIẾT GIAO DỊCH THANH TOÁN TIỀN PHÒNG"]);
    rows.push([
      "Thời gian thanh toán",
      "Mã đơn",
      "Phòng",
      "Khách lưu trú",
      "Nguồn đặt",
      "Ngày nhận phòng",
      "Ngày trả phòng",
      "Số tiền (VNĐ)",
      "Hình thức thanh toán",
      "Ghi chú",
    ]);

    for (const p of payments) {
      rows.push([
        formatDateTime(p.paidAt),
        p.booking.bookingCode,
        p.booking.room.roomNumber,
        p.booking.guest.fullName,
        BOOKING_SOURCE_LABELS[p.booking.source],
        formatDate(p.booking.checkIn),
        formatDate(p.booking.checkOut),
        String(p.amount),
        PAYMENT_METHOD_LABELS[p.method],
        p.note ?? "",
      ]);
    }

    // UTF-8 BOM để Microsoft Excel hiển thị đúng dấu tiếng Việt
    const csv =
      "\uFEFF" + rows.map((r) => r.map(escapeCsv).join(",")).join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="doanh-thu-phong-desertvilla-${range}-${todayStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Lỗi xuất CSV doanh thu tiền phòng:", error);
    return NextResponse.json(
      { error: "Không thể xuất file báo cáo doanh thu tiền phòng." },
      { status: 500 }
    );
  }
}
