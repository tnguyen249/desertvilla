import { NextRequest, NextResponse } from "next/server";
import { BookingSource, BookingStatus, PaymentMethod } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, formatDate, formatDateTime } from "@/lib/format";
import {
  BOOKING_SOURCE_LABELS,
  BOOKING_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/constants";
import {
  addDaysToDateString,
  getTodayVnDateString,
} from "@/services/booking.service";
import { checkPrivilegedApiAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Granularity = "day" | "week" | "month";
type SourceFilter = "ALL" | "DIRECT_GROUP" | "BOOKING_COM" | "OTHER_OTA";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function escapeCsv(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getMondayOfWeekStr(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDaysToDateString(dateStr, diff);
}

function getFirstDayOfMonthStr(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

function getLastDayOfMonthStr(dateStr: string): string {
  const [y, m] = dateStr.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

function fmtShortDay(dateStr: string): string {
  const [, m, d] = dateStr.split("-");
  return `${d}/${m}`;
}

function fmtFullDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function getBucketMeta(dateStr: string, granularity: Granularity) {
  if (granularity === "day") {
    return { key: dateStr, label: fmtFullDay(dateStr) };
  }
  if (granularity === "week") {
    const monday = getMondayOfWeekStr(dateStr);
    const sunday = addDaysToDateString(monday, 6);
    return {
      key: monday,
      label: `Tuần ${fmtShortDay(monday)} – ${fmtShortDay(sunday)}`,
    };
  }
  const monthKey = dateStr.slice(0, 7);
  const [y, m] = monthKey.split("-");
  return { key: monthKey, label: `Tháng ${m}/${y}` };
}

function matchesSourceFilter(source: BookingSource, filter: SourceFilter): boolean {
  if (filter === "ALL") return true;
  if (filter === "DIRECT_GROUP") {
    return (
      source === BookingSource.DIRECT ||
      source === BookingSource.WALK_IN ||
      source === BookingSource.FACEBOOK
    );
  }
  if (filter === "BOOKING_COM") return source === BookingSource.BOOKING_COM;
  return source === BookingSource.AGODA;
}

function isDepositPayment(note: string | null, status: BookingStatus): boolean {
  if (note && /cọc|coc|deposit/i.test(note)) return true;
  return status === BookingStatus.CONFIRMED;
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
    const todayStr = getTodayVnDateString();
    const preset = searchParams.get("preset") ?? searchParams.get("range") ?? "month";
    const rawFrom = searchParams.get("from");
    const rawTo = searchParams.get("to");

    let fromStr = todayStr;
    let toStr = todayStr;

    if (preset === "custom" && rawFrom && rawTo && DATE_RE.test(rawFrom) && DATE_RE.test(rawTo)) {
      fromStr = rawFrom <= rawTo ? rawFrom : rawTo;
      toStr = rawFrom <= rawTo ? rawTo : rawFrom;
    } else if (preset === "yesterday") {
      const yest = addDaysToDateString(todayStr, -1);
      fromStr = yest;
      toStr = yest;
    } else if (preset === "week") {
      fromStr = getMondayOfWeekStr(todayStr);
      toStr = addDaysToDateString(fromStr, 6);
    } else if (preset === "month") {
      fromStr = getFirstDayOfMonthStr(todayStr);
      toStr = getLastDayOfMonthStr(todayStr);
    } else {
      fromStr = todayStr;
      toStr = todayStr;
    }

    const rawGran = searchParams.get("granularity");
    const granularity: Granularity =
      rawGran === "week" ? "week" : rawGran === "month" ? "month" : "day";

    const rawSource = searchParams.get("source");
    const sourceFilter: SourceFilter =
      rawSource === "DIRECT_GROUP" ||
      rawSource === "BOOKING_COM" ||
      rawSource === "OTHER_OTA"
        ? rawSource
        : "ALL";

    const rawMethod = searchParams.get("method");
    const methodFilter: "ALL" | PaymentMethod =
      rawMethod === "CASH" ||
      rawMethod === "BANK_TRANSFER" ||
      rawMethod === "CARD" ||
      rawMethod === "OTA_COLLECT"
        ? rawMethod
        : "ALL";

    const startAt = fromZonedTime(`${fromStr}T00:00:00`, APP_TIMEZONE);
    const endAt = fromZonedTime(`${toStr}T23:59:59.999`, APP_TIMEZONE);

    const paymentsRaw = await prisma.payment.findMany({
      where: { paidAt: { gte: startAt, lte: endAt } },
      include: {
        booking: {
          select: {
            id: true,
            bookingCode: true,
            checkIn: true,
            checkOut: true,
            source: true,
            status: true,
            room: { select: { roomNumber: true } },
            guest: { select: { fullName: true } },
          },
        },
      },
      orderBy: { paidAt: "asc" },
    });

    const filtered = paymentsRaw.filter(
      (p) =>
        matchesSourceFilter(p.booking.source, sourceFilter) &&
        (methodFilter === "ALL" || p.method === methodFilter)
    );

    const isActiveBooking = (status: BookingStatus) =>
      status !== BookingStatus.CANCELLED && status !== BookingStatus.NO_SHOW;

    const bucketOrder: string[] = [];
    const bucketMap = new Map<
      string,
      {
        label: string;
        bookingIds: Set<string>;
        cash: number;
        bankTransfer: number;
        card: number;
        otaCollect: number;
        total: number;
        hasDeposit: boolean;
        hasRefund: boolean;
      }
    >();

    let cursor = fromStr;
    let guard = 0;
    while (cursor <= toStr && guard < 400) {
      const meta = getBucketMeta(cursor, granularity);
      if (!bucketMap.has(meta.key)) {
        bucketOrder.push(meta.key);
        bucketMap.set(meta.key, {
          label: meta.label,
          bookingIds: new Set(),
          cash: 0,
          bankTransfer: 0,
          card: 0,
          otaCollect: 0,
          total: 0,
          hasDeposit: false,
          hasRefund: false,
        });
      }
      cursor = addDaysToDateString(cursor, 1);
      guard += 1;
    }

    let grandCash = 0;
    let grandBank = 0;
    let grandCard = 0;
    let grandOta = 0;
    let grandTotal = 0;
    const grandBookingIds = new Set<string>();

    for (const p of filtered) {
      const vnDateStr = formatInTimeZone(p.paidAt, APP_TIMEZONE, "yyyy-MM-dd");
      const meta = getBucketMeta(vnDateStr, granularity);
      const entry = bucketMap.get(meta.key);
      if (!entry) continue;

      if (!isActiveBooking(p.booking.status) || p.amount < 0) {
        entry.hasRefund = true;
        continue;
      }

      entry.bookingIds.add(p.booking.id);
      grandBookingIds.add(p.booking.id);
      entry.total += p.amount;
      grandTotal += p.amount;
      if (isDepositPayment(p.note, p.booking.status)) entry.hasDeposit = true;

      if (p.method === PaymentMethod.CASH) {
        entry.cash += p.amount;
        grandCash += p.amount;
      } else if (p.method === PaymentMethod.BANK_TRANSFER) {
        entry.bankTransfer += p.amount;
        grandBank += p.amount;
      } else if (p.method === PaymentMethod.CARD) {
        entry.card += p.amount;
        grandCard += p.amount;
      } else if (p.method === PaymentMethod.OTA_COLLECT) {
        entry.otaCollect += p.amount;
        grandOta += p.amount;
      }
    }

    const rows: string[][] = [
      ["BÁO CÁO DOANH THU THỰC THU — DESERTVILLA"],
      ["Kỳ báo cáo", `${fmtFullDay(fromStr)} – ${fmtFullDay(toStr)}`],
      [
        "Độ chi tiết",
        granularity === "day"
          ? "Theo Ngày"
          : granularity === "week"
            ? "Theo Tuần"
            : "Theo Tháng",
      ],
      ["Múi giờ", "Asia/Ho_Chi_Minh (UTC+7)"],
      [
        "Nguyên tắc ghi nhận",
        "Thực thu theo ngày thanh toán khi khách nhận phòng",
      ],
      [],
      ["TỔNG HỢP THEO KỲ"],
      [
        "Kỳ",
        "Số lượt nhận phòng",
        "Tiền mặt (VNĐ)",
        "Chuyển khoản (VNĐ)",
        "Thẻ (VNĐ)",
        "Thu hộ OTA (VNĐ)",
        "Tổng thực thu (VNĐ)",
        "Ghi chú",
      ],
    ];

    for (const key of bucketOrder) {
      const entry = bucketMap.get(key)!;
      const notes: string[] = [];
      if (entry.hasDeposit) notes.push("Có tiền cọc");
      if (entry.hasRefund) notes.push("Có hoàn/hủy");
      rows.push([
        entry.label,
        String(entry.bookingIds.size),
        String(entry.cash),
        String(entry.bankTransfer),
        String(entry.card),
        String(entry.otaCollect),
        String(entry.total),
        notes.join(" • "),
      ]);
    }

    rows.push([
      "TỔNG CỘNG",
      String(grandBookingIds.size),
      String(grandCash),
      String(grandBank),
      String(grandCard),
      String(grandOta),
      String(grandTotal),
      "",
    ]);

    rows.push([]);
    rows.push(["CHI TIẾT GIAO DỊCH ĐỐI SOÁT"]);
    rows.push([
      "Mã đặt phòng",
      "Phòng",
      "Tên khách",
      "Nguồn đặt",
      "Giờ thanh toán (nhận phòng)",
      "Số tiền (VNĐ)",
      "Phương thức",
      "Nhân viên thu",
      "Trạng thái",
      "Ghi chú",
    ]);

    for (const p of filtered) {
      rows.push([
        p.booking.bookingCode,
        p.booking.room.roomNumber,
        p.booking.guest.fullName,
        BOOKING_SOURCE_LABELS[p.booking.source],
        formatDateTime(p.paidAt),
        String(p.amount),
        PAYMENT_METHOD_LABELS[p.method],
        "—",
        BOOKING_STATUS_LABELS[p.booking.status],
        p.note ?? "",
      ]);
    }

    // UTF-8 BOM để Microsoft Excel hiển thị đúng tiếng Việt
    const csv =
      "\uFEFF" + rows.map((r) => r.map(escapeCsv).join(",")).join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bao-cao-doanh-thu-desertvilla-${fromStr}-den-${toStr}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Lỗi xuất CSV doanh thu:", error);
    return NextResponse.json(
      { error: "Không thể xuất file báo cáo doanh thu." },
      { status: 500 }
    );
  }
}
