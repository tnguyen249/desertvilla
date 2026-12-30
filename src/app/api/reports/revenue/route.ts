import { NextRequest, NextResponse } from "next/server";
import {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  PaymentMethod,
} from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import {
  addDaysToDateString,
  calculateNights,
  getTodayVnDateString,
} from "@/services/booking.service";
import { checkPrivilegedApiAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Granularity = "day" | "week" | "month";
type SourceFilter = "ALL" | "DIRECT_GROUP" | "BOOKING_COM" | "OTHER_OTA";
type MethodFilter = "ALL" | PaymentMethod;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function daysBetweenInclusive(startStr: string, endStr: string): number {
  const [sy, sm, sd] = startStr.split("-").map(Number);
  const [ey, em, ed] = endStr.split("-").map(Number);
  const diff = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (1000 * 60 * 60 * 24)
  );
  return Math.max(1, diff + 1);
}

function getMondayOfWeekStr(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = CN, 1 = T2 ...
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

function getBucketMeta(
  dateStr: string,
  granularity: Granularity
): { key: string; label: string; shortLabel: string; sortKey: string } {
  if (granularity === "day") {
    return {
      key: dateStr,
      label: fmtFullDay(dateStr),
      shortLabel: fmtShortDay(dateStr),
      sortKey: dateStr,
    };
  }
  if (granularity === "week") {
    const monday = getMondayOfWeekStr(dateStr);
    const sunday = addDaysToDateString(monday, 6);
    return {
      key: monday,
      label: `Tuần ${fmtShortDay(monday)} – ${fmtShortDay(sunday)}`,
      shortLabel: `${fmtShortDay(monday)}–${fmtShortDay(sunday)}`,
      sortKey: monday,
    };
  }
  const monthKey = dateStr.slice(0, 7); // YYYY-MM
  const [y, m] = monthKey.split("-");
  return {
    key: monthKey,
    label: `Tháng ${m}/${y}`,
    shortLabel: `T${m}/${y.slice(2)}`,
    sortKey: monthKey,
  };
}

function buildBucketsInRange(
  startStr: string,
  endStr: string,
  granularity: Granularity
): Array<{ key: string; label: string; shortLabel: string; sortKey: string }> {
  const seen = new Map<
    string,
    { key: string; label: string; shortLabel: string; sortKey: string }
  >();
  let cursor = startStr;
  let guard = 0;
  while (cursor <= endStr && guard < 400) {
    const meta = getBucketMeta(cursor, granularity);
    if (!seen.has(meta.key)) {
      seen.set(meta.key, meta);
    }
    cursor = addDaysToDateString(cursor, 1);
    guard += 1;
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.sortKey.localeCompare(b.sortKey)
  );
}

function matchesSourceFilter(
  source: BookingSource,
  filter: SourceFilter
): boolean {
  if (filter === "ALL") return true;
  if (filter === "DIRECT_GROUP") {
    return (
      source === BookingSource.DIRECT ||
      source === BookingSource.WALK_IN ||
      source === BookingSource.FACEBOOK
    );
  }
  if (filter === "BOOKING_COM") {
    return source === BookingSource.BOOKING_COM;
  }
  return source === BookingSource.AGODA;
}

function getSourceGroup(source: BookingSource): "DIRECT_GROUP" | "BOOKING_COM" | "OTHER_OTA" {
  if (source === BookingSource.BOOKING_COM) return "BOOKING_COM";
  if (source === BookingSource.AGODA) return "OTHER_OTA";
  return "DIRECT_GROUP";
}

function isDepositPayment(note: string | null, status: BookingStatus): boolean {
  if (note && /cọc|coc|deposit/i.test(note)) return true;
  return status === BookingStatus.CONFIRMED;
}

function calcPercentChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

function resolvePeriodDates(searchParams: URLSearchParams) {
  const todayStr = getTodayVnDateString();
  const preset = searchParams.get("preset") ?? "month";
  const rawFrom = searchParams.get("from");
  const rawTo = searchParams.get("to");

  let fromStr = todayStr;
  let toStr = todayStr;
  let periodLabel = "";

  if (preset === "custom" && rawFrom && rawTo && DATE_RE.test(rawFrom) && DATE_RE.test(rawTo)) {
    fromStr = rawFrom <= rawTo ? rawFrom : rawTo;
    toStr = rawFrom <= rawTo ? rawTo : rawFrom;
    periodLabel = `${fmtFullDay(fromStr)} – ${fmtFullDay(toStr)}`;
  } else if (preset === "yesterday") {
    const yest = addDaysToDateString(todayStr, -1);
    fromStr = yest;
    toStr = yest;
    periodLabel = `Hôm qua (${fmtFullDay(yest)})`;
  } else if (preset === "week") {
    fromStr = getMondayOfWeekStr(todayStr);
    toStr = addDaysToDateString(fromStr, 6);
    periodLabel = `Tuần này (${fmtFullDay(fromStr)} – ${fmtFullDay(toStr)})`;
  } else if (preset === "month") {
    fromStr = getFirstDayOfMonthStr(todayStr);
    toStr = getLastDayOfMonthStr(todayStr);
    periodLabel = `Tháng ${todayStr.slice(5, 7)}/${todayStr.slice(0, 4)}`;
  } else {
    fromStr = todayStr;
    toStr = todayStr;
    periodLabel = `Hôm nay (${fmtFullDay(todayStr)})`;
  }

  const daysCount = daysBetweenInclusive(fromStr, toStr);
  const prevToStr = addDaysToDateString(fromStr, -1);
  const prevFromStr = addDaysToDateString(prevToStr, -(daysCount - 1));

  return {
    todayStr,
    preset,
    fromStr,
    toStr,
    daysCount,
    prevFromStr,
    prevToStr,
    periodLabel,
  };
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
    const {
      todayStr,
      preset,
      fromStr,
      toStr,
      daysCount,
      prevFromStr,
      prevToStr,
      periodLabel,
    } = resolvePeriodDates(searchParams);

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
    const methodFilter: MethodFilter =
      rawMethod === "CASH" ||
      rawMethod === "BANK_TRANSFER" ||
      rawMethod === "CARD" ||
      rawMethod === "OTA_COLLECT"
        ? rawMethod
        : "ALL";

    const rangeStart = fromZonedTime(`${fromStr}T00:00:00`, APP_TIMEZONE);
    const rangeEnd = fromZonedTime(`${toStr}T23:59:59.999`, APP_TIMEZONE);
    const prevStart = fromZonedTime(`${prevFromStr}T00:00:00`, APP_TIMEZONE);
    const prevEnd = fromZonedTime(`${prevToStr}T23:59:59.999`, APP_TIMEZONE);

    const [rooms, currentPaymentsRaw, prevPaymentsRaw] = await Promise.all([
      prisma.room.findMany({
        select: { id: true, housekeepingStatus: true },
      }),
      prisma.payment.findMany({
        where: {
          paidAt: { gte: rangeStart, lte: rangeEnd },
        },
        include: {
          booking: {
            select: {
              id: true,
              bookingCode: true,
              checkIn: true,
              checkOut: true,
              source: true,
              status: true,
              room: {
                select: {
                  roomNumber: true,
                  roomType: { select: { id: true, name: true } },
                },
              },
              guest: { select: { fullName: true } },
            },
          },
        },
        orderBy: { paidAt: "desc" },
      }),
      prisma.payment.findMany({
        where: {
          paidAt: { gte: prevStart, lte: prevEnd },
        },
        include: {
          booking: {
            select: {
              id: true,
              checkIn: true,
              checkOut: true,
              source: true,
              status: true,
            },
          },
        },
      }),
    ]);

    const sellableRoomsCount = Math.max(
      1,
      rooms.filter(
        (r) =>
          r.housekeepingStatus !== HousekeepingStatus.MAINTENANCE &&
          r.housekeepingStatus !== HousekeepingStatus.OOO
      ).length
    );
    const totalRoomsCount = rooms.length;

    const filterPayment = <
      T extends {
        method: PaymentMethod;
        booking: { source: BookingSource };
      },
    >(
      list: T[]
    ) =>
      list.filter(
        (p) =>
          matchesSourceFilter(p.booking.source, sourceFilter) &&
          (methodFilter === "ALL" || p.method === methodFilter)
      );

    const currentFiltered = filterPayment(currentPaymentsRaw);
    const prevFiltered = filterPayment(prevPaymentsRaw);

    const isActiveBooking = (status: BookingStatus) =>
      status !== BookingStatus.CANCELLED && status !== BookingStatus.NO_SHOW;

    // Tách doanh thu thực thu vs hoàn/hủy
    const activeCurrent = currentFiltered.filter(
      (p) => isActiveBooking(p.booking.status) && p.amount >= 0
    );
    const refundOrCancelledCurrent = currentFiltered.filter(
      (p) => !isActiveBooking(p.booking.status) || p.amount < 0
    );

    const activePrev = prevFiltered.filter(
      (p) => isActiveBooking(p.booking.status) && p.amount >= 0
    );

    // Tính KPI kỳ hiện tại
    let totalRevenue = 0;
    let depositAmount = 0;
    let cashAmount = 0;
    let bankTransferAmount = 0;
    let cardAmount = 0;
    let otaCollectAmount = 0;
    const currentBookingIds = new Set<string>();
    let totalNightsSold = 0;

    for (const p of activeCurrent) {
      totalRevenue += p.amount;
      if (isDepositPayment(p.note, p.booking.status)) {
        depositAmount += p.amount;
      }
      if (p.method === PaymentMethod.CASH) cashAmount += p.amount;
      else if (p.method === PaymentMethod.BANK_TRANSFER)
        bankTransferAmount += p.amount;
      else if (p.method === PaymentMethod.CARD) cardAmount += p.amount;
      else if (p.method === PaymentMethod.OTA_COLLECT)
        otaCollectAmount += p.amount;

      if (!currentBookingIds.has(p.booking.id)) {
        currentBookingIds.add(p.booking.id);
        totalNightsSold += calculateNights(p.booking.checkIn, p.booking.checkOut);
      }
    }

    const cancelledOrRefundAmount = refundOrCancelledCurrent.reduce(
      (sum, p) => sum + Math.abs(p.amount),
      0
    );
    const checkInCount = currentBookingIds.size;
    const adr = checkInCount > 0 ? Math.round(totalRevenue / checkInCount) : 0;
    const capacityRoomNights = sellableRoomsCount * daysCount;
    const occupancyRate =
      capacityRoomNights > 0
        ? Math.min(100, Math.round((totalNightsSold / capacityRoomNights) * 100))
        : 0;

    // Tính KPI kỳ liền trước để so sánh %
    let prevRevenue = 0;
    const prevBookingIds = new Set<string>();
    let prevNightsSold = 0;
    for (const p of activePrev) {
      prevRevenue += p.amount;
      if (!prevBookingIds.has(p.booking.id)) {
        prevBookingIds.add(p.booking.id);
        prevNightsSold += calculateNights(p.booking.checkIn, p.booking.checkOut);
      }
    }
    const prevCheckInCount = prevBookingIds.size;
    const prevAdr =
      prevCheckInCount > 0 ? Math.round(prevRevenue / prevCheckInCount) : 0;
    const prevOccupancyRate =
      capacityRoomNights > 0
        ? Math.min(100, Math.round((prevNightsSold / capacityRoomNights) * 100))
        : 0;

    // Gom nhóm theo Ngày / Tuần / Tháng theo giờ Việt Nam (Asia/Ho_Chi_Minh)
    const buckets = buildBucketsInRange(fromStr, toStr, granularity);
    const bucketMap = new Map<
      string,
      {
        key: string;
        label: string;
        shortLabel: string;
        bookingIds: Set<string>;
        cashAmount: number;
        bankTransferAmount: number;
        cardAmount: number;
        otaCollectAmount: number;
        totalAmount: number;
        depositAmount: number;
        refundAmount: number;
        paymentCount: number;
      }
    >();

    for (const b of buckets) {
      bucketMap.set(b.key, {
        key: b.key,
        label: b.label,
        shortLabel: b.shortLabel,
        bookingIds: new Set(),
        cashAmount: 0,
        bankTransferAmount: 0,
        cardAmount: 0,
        otaCollectAmount: 0,
        totalAmount: 0,
        depositAmount: 0,
        refundAmount: 0,
        paymentCount: 0,
      });
    }

    for (const p of currentFiltered) {
      const vnDateStr = formatInTimeZone(p.paidAt, APP_TIMEZONE, "yyyy-MM-dd");
      const meta = getBucketMeta(vnDateStr, granularity);
      const entry = bucketMap.get(meta.key);
      if (!entry) continue;

      if (!isActiveBooking(p.booking.status) || p.amount < 0) {
        entry.refundAmount += Math.abs(p.amount);
        continue;
      }

      entry.paymentCount += 1;
      entry.totalAmount += p.amount;
      entry.bookingIds.add(p.booking.id);
      if (isDepositPayment(p.note, p.booking.status)) {
        entry.depositAmount += p.amount;
      }
      if (p.method === PaymentMethod.CASH) entry.cashAmount += p.amount;
      else if (p.method === PaymentMethod.BANK_TRANSFER)
        entry.bankTransferAmount += p.amount;
      else if (p.method === PaymentMethod.CARD) entry.cardAmount += p.amount;
      else if (p.method === PaymentMethod.OTA_COLLECT)
        entry.otaCollectAmount += p.amount;
    }

    const series = buckets.map((b) => {
      const entry = bucketMap.get(b.key)!;
      const notes: string[] = [];
      if (entry.depositAmount > 0) notes.push("Có tiền cọc");
      if (entry.refundAmount > 0) notes.push("Có hoàn/hủy");
      return {
        key: entry.key,
        label: entry.label,
        shortLabel: entry.shortLabel,
        checkInCount: entry.bookingIds.size,
        paymentCount: entry.paymentCount,
        cashAmount: entry.cashAmount,
        bankTransferAmount: entry.bankTransferAmount,
        cardAmount: entry.cardAmount,
        otaCollectAmount: entry.otaCollectAmount,
        totalAmount: entry.totalAmount,
        depositAmount: entry.depositAmount,
        refundAmount: entry.refundAmount,
        note: notes.join(" • "),
      };
    });

    // Tỷ trọng theo nguồn khách
    const sourceTotals = {
      DIRECT_GROUP: { label: "Trực tiếp / Khách lẻ", revenue: 0, color: "#059669" },
      BOOKING_COM: { label: "Booking.com", revenue: 0, color: "#2563eb" },
      OTHER_OTA: { label: "OTA khác (Agoda)", revenue: 0, color: "#0284c7" },
    };

    // Tỷ trọng theo loại phòng
    const roomTypeMap = new Map<string, { name: string; revenue: number; count: number }>();

    for (const p of activeCurrent) {
      const grp = getSourceGroup(p.booking.source);
      sourceTotals[grp].revenue += p.amount;

      const rt = p.booking.room.roomType;
      const cur = roomTypeMap.get(rt.id) ?? { name: rt.name, revenue: 0, count: 0 };
      cur.revenue += p.amount;
      cur.count += 1;
      roomTypeMap.set(rt.id, cur);
    }

    const bySource = (
      Object.entries(sourceTotals) as Array<
        [keyof typeof sourceTotals, { label: string; revenue: number; color: string }]
      >
    ).map(([key, item]) => ({
      key,
      label: item.label,
      revenue: item.revenue,
      color: item.color,
      share: totalRevenue > 0 ? Math.round((item.revenue / totalRevenue) * 100) : 0,
    }));

    const roomTypeColors = ["#0f766e", "#2563eb", "#d97706", "#7c3aed", "#db2777", "#475569"];
    const byRoomType = Array.from(roomTypeMap.entries())
      .map(([id, item], idx) => ({
        key: id,
        label: item.name,
        revenue: item.revenue,
        count: item.count,
        color: roomTypeColors[idx % roomTypeColors.length],
        share: totalRevenue > 0 ? Math.round((item.revenue / totalRevenue) * 100) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // Danh sách giao dịch chi tiết để đối soát khi bấm vào từng dòng/ngày
    const transactions = currentFiltered.map((p) => {
      const vnDateStr = formatInTimeZone(p.paidAt, APP_TIMEZONE, "yyyy-MM-dd");
      const meta = getBucketMeta(vnDateStr, granularity);
      const isCancelledOrRefund =
        !isActiveBooking(p.booking.status) || p.amount < 0;
      return {
        id: p.id,
        bucketKey: meta.key,
        bookingCode: p.booking.bookingCode,
        roomNumber: p.booking.room.roomNumber,
        roomTypeName: p.booking.room.roomType.name,
        guestName: p.booking.guest.fullName,
        source: p.booking.source,
        paidAt: p.paidAt.toISOString(),
        amount: p.amount,
        method: p.method,
        collectedBy: "—",
        status: p.booking.status,
        note: p.note ?? "",
        isDeposit: isDepositPayment(p.note, p.booking.status),
        isCancelledOrRefund,
      };
    });

    const cashShare =
      totalRevenue > 0 ? Math.round((cashAmount / totalRevenue) * 100) : 0;
    const transferShare =
      totalRevenue > 0
        ? Math.round((bankTransferAmount / totalRevenue) * 100)
        : 0;
    const otherPayShare =
      totalRevenue > 0 ? Math.max(0, 100 - cashShare - transferShare) : 0;

    return NextResponse.json({
      preset,
      granularity,
      sourceFilter,
      methodFilter,
      todayStr,
      fromStr,
      toStr,
      daysCount,
      periodLabel,
      totalRoomsCount,
      sellableRoomsCount,
      kpis: {
        totalRevenue,
        revenueChangePct: calcPercentChange(totalRevenue, prevRevenue),
        checkInCount,
        checkInChangePct: calcPercentChange(checkInCount, prevCheckInCount),
        totalNightsSold,
        adr,
        adrChangePct: calcPercentChange(adr, prevAdr),
        occupancyRate,
        occupancyChangePct: calcPercentChange(occupancyRate, prevOccupancyRate),
        depositAmount,
        cancelledOrRefundAmount,
        cashAmount,
        bankTransferAmount,
        cardAmount,
        otaCollectAmount,
        cashShare,
        transferShare,
        otherPayShare,
        paymentCount: activeCurrent.length,
      },
      series,
      bySource,
      byRoomType,
      transactions,
    });
  } catch (error) {
    console.error("Lỗi API báo cáo doanh thu:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu báo cáo doanh thu." },
      { status: 500 }
    );
  }
}
