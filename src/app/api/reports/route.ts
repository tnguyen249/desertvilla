import { NextRequest, NextResponse } from "next/server";
import {
  BookingSource,
  BookingStatus,
  CashDirection,
  HousekeepingStatus,
  PaymentMethod,
} from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import {
  addDaysToDateString,
  getTodayVnDateString,
} from "@/services/booking.service";
import { getDaily17hCutoffWindow } from "@/lib/business-day";
import { checkPrivilegedApiAccess } from "@/lib/auth";

/**
 * Đếm số đêm lưu trú của 1 đơn đặt phòng nằm trong đoạn ngày [periodStartStr, periodEndInclusiveStr]
 */
function countNightsInPeriod(
  checkIn: Date,
  checkOut: Date,
  periodStartStr: string,
  periodEndInclusiveStr: string
): number {
  const inStr = formatInTimeZone(checkIn, APP_TIMEZONE, "yyyy-MM-dd");
  const outStr = formatInTimeZone(checkOut, APP_TIMEZONE, "yyyy-MM-dd");
  const periodEndExclusiveStr = addDaysToDateString(periodEndInclusiveStr, 1);

  const effStartStr = inStr > periodStartStr ? inStr : periodStartStr;
  const effEndStr =
    outStr < periodEndExclusiveStr ? outStr : periodEndExclusiveStr;

  const [sy, sm, sd] = effStartStr.split("-").map(Number);
  const [ey, em, ed] = effEndStr.split("-").map(Number);
  const diff = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (1000 * 60 * 60 * 24)
  );
  return Math.max(0, diff);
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
    const range: "daily17" | "day" | "week" | "month" =
      rawRange === "daily17"
        ? "daily17"
        : rawRange === "day"
          ? "day"
          : rawRange === "month"
            ? "month"
            : "week";

    const todayStr = getTodayVnDateString();
    const cutoff = getDaily17hCutoffWindow(searchParams.get("date"));
    const anchorDateStr = range === "daily17" ? cutoff.reportDateStr : todayStr;
    const totalDays =
      range === "month" ? 30 : range === "day" || range === "daily17" ? 1 : 7;

    const startStr =
      range === "daily17"
        ? cutoff.reportDateStr
        : addDaysToDateString(todayStr, -(totalDays - 1));
    const forecastEndStr = addDaysToDateString(todayStr, 7);

    const periodStart =
      range === "daily17"
        ? cutoff.windowStart
        : fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
    const periodEnd =
      range === "daily17"
        ? cutoff.windowEnd
        : fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);

    const bookingQueryStart = fromZonedTime(
      `${startStr < todayStr ? startStr : todayStr}T00:00:00`,
      APP_TIMEZONE
    );
    const queryEnd = fromZonedTime(
      `${forecastEndStr > anchorDateStr ? forecastEndStr : addDaysToDateString(anchorDateStr, 1)}T23:59:59`,
      APP_TIMEZONE
    );

    // Dùng nửa khoảng [windowStart, windowEnd) cho chế độ chốt 17:00 để không bao giờ trùng hay sót giao dịch đúng 17:00:00
    const paymentWhere =
      range === "daily17"
        ? {
            paidAt: { gte: periodStart, lt: periodEnd },
            booking: {
              status: {
                notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW],
              },
            },
          }
        : {
            paidAt: { gte: periodStart, lte: periodEnd },
            booking: {
              status: {
                notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW],
              },
            },
          };

    const extraChargeWhere =
      range === "daily17"
        ? { createdAt: { gte: periodStart, lt: periodEnd } }
        : { createdAt: { gte: periodStart, lte: periodEnd } };

    const [rooms, bookings, periodPayments, cashTransactions, inHouseBookings] =
      await Promise.all([
        prisma.room.findMany({
          select: { id: true, housekeepingStatus: true },
        }),
        prisma.booking.findMany({
          where: {
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
            checkIn: { lt: queryEnd },
            checkOut: { gt: bookingQueryStart },
          },
          select: {
            id: true,
            bookingCode: true,
            roomId: true,
            room: {
              select: {
                roomNumber: true,
                roomType: { select: { name: true } },
              },
            },
            guest: {
              select: { fullName: true, phone: true },
            },
            checkIn: true,
            checkOut: true,
            roomPrice: true,
            totalAmount: true,
            paidAmount: true,
            source: true,
            status: true,
            extraCharges: {
              where: extraChargeWhere,
              select: { totalPrice: true },
            },
          },
        }),
        prisma.payment.findMany({
          where: paymentWhere,
          include: {
            booking: {
              select: {
                id: true,
                bookingCode: true,
                source: true,
                status: true,
                totalAmount: true,
                paidAmount: true,
                checkIn: true,
                checkOut: true,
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
          orderBy: { paidAt: "desc" },
        }),
        range === "daily17"
          ? prisma.cashTransaction.findMany({
              where: { occurredAt: { gte: periodStart, lt: periodEnd } },
              select: { direction: true, amount: true, method: true },
            })
          : Promise.resolve([]),
        range === "daily17"
          ? prisma.booking.findMany({
              where: { status: BookingStatus.CHECKED_IN },
              select: {
                id: true,
                bookingCode: true,
                checkIn: true,
                checkOut: true,
                totalAmount: true,
                paidAmount: true,
                source: true,
                room: { select: { roomNumber: true } },
                guest: { select: { fullName: true, phone: true } },
              },
              orderBy: { room: { roomNumber: "asc" } },
            })
          : Promise.resolve([]),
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

    // 1. Biểu đồ công suất phòng (%)
    const seriesLength = range === "daily17" ? 7 : totalDays;
    const seriesStartStr =
      range === "daily17" ? addDaysToDateString(anchorDateStr, -6) : startStr;

    const occupancySeries = Array.from({ length: seriesLength }, (_, idx) => {
      const dateStr = addDaysToDateString(seriesStartStr, idx);
      const dayIn = fromZonedTime(`${dateStr}T14:00:00`, APP_TIMEZONE);
      const nextDateStr = addDaysToDateString(dateStr, 1);
      const dayOut = fromZonedTime(`${nextDateStr}T12:00:00`, APP_TIMEZONE);

      const occupiedRoomIds = new Set<string>();
      for (const b of bookings) {
        if (b.status === BookingStatus.CHECKED_OUT && dateStr >= todayStr) {
          continue;
        }
        if (b.checkIn < dayOut && b.checkOut > dayIn) {
          occupiedRoomIds.add(b.roomId);
        }
      }

      const occupied = occupiedRoomIds.size;
      const rate = Math.round((occupied / sellableRoomsCount) * 100);
      return {
        dateStr,
        label: formatInTimeZone(dayIn, APP_TIMEZONE, "dd/MM"),
        fullDate: formatInTimeZone(dayIn, APP_TIMEZONE, "dd/MM/yyyy"),
        occupied,
        available: Math.max(0, sellableRoomsCount - occupied),
        occupancyRate: Math.min(100, rate),
      };
    });

    const averageOccupancy =
      range === "daily17"
        ? (occupancySeries[occupancySeries.length - 1]?.occupancyRate ?? 0)
        : occupancySeries.length > 0
          ? Math.round(
              occupancySeries.reduce((sum, item) => sum + item.occupancyRate, 0) /
                occupancySeries.length
            )
          : 0;

    // 2. Doanh thu theo nguồn
    const revenueMap: Record<
      BookingSource,
      { revenue: number; count: number; nights: number }
    > = {
      DIRECT: { revenue: 0, count: 0, nights: 0 },
      BOOKING_COM: { revenue: 0, count: 0, nights: 0 },
      AGODA: { revenue: 0, count: 0, nights: 0 },
      WALK_IN: { revenue: 0, count: 0, nights: 0 },
      FACEBOOK: { revenue: 0, count: 0, nights: 0 },
    };

    let roomRevenue = 0;
    let extraChargeRevenue = 0;

    for (const b of bookings) {
      const nightsInPeriod = countNightsInPeriod(
        b.checkIn,
        b.checkOut,
        startStr,
        anchorDateStr
      );
      const extraInPeriod = b.extraCharges.reduce(
        (sum, c) => sum + c.totalPrice,
        0
      );

      if (nightsInPeriod > 0 || extraInPeriod > 0) {
        const bookingRoomRev = nightsInPeriod * b.roomPrice;
        roomRevenue += bookingRoomRev;
        extraChargeRevenue += extraInPeriod;

        if (range !== "daily17") {
          const bookingTotalRev = bookingRoomRev + extraInPeriod;
          revenueMap[b.source].revenue += bookingTotalRev;
          revenueMap[b.source].nights += nightsInPeriod;
          revenueMap[b.source].count += 1;
        }
      }
    }

    // 3. Doanh thu thực thu theo Payment.paidAt (Cash-basis)
    const collectedByMethod: Record<PaymentMethod, number> = {
      CASH: 0,
      BANK_TRANSFER: 0,
      CARD: 0,
      OTA_COLLECT: 0,
    };
    const dailyCollectedMap = new Map<
      string,
      {
        collectedAmount: number;
        cashAmount: number;
        bankTransferAmount: number;
        cardAmount: number;
        otaCollectAmount: number;
        paymentCount: number;
      }
    >();
    let totalCollected = 0;
    const paidBookingSetBySource: Record<BookingSource, Set<string>> = {
      DIRECT: new Set(),
      BOOKING_COM: new Set(),
      AGODA: new Set(),
      WALK_IN: new Set(),
      FACEBOOK: new Set(),
    };

    for (const p of periodPayments) {
      collectedByMethod[p.method] += p.amount;
      totalCollected += p.amount;

      if (range === "daily17") {
        const src = p.booking.source;
        revenueMap[src].revenue += p.amount;
        paidBookingSetBySource[src].add(p.booking.id);
      }

      const payDateStr = formatInTimeZone(p.paidAt, APP_TIMEZONE, "yyyy-MM-dd");
      const entry = dailyCollectedMap.get(payDateStr) ?? {
        collectedAmount: 0,
        cashAmount: 0,
        bankTransferAmount: 0,
        cardAmount: 0,
        otaCollectAmount: 0,
        paymentCount: 0,
      };
      entry.collectedAmount += p.amount;
      entry.paymentCount += 1;
      if (p.method === PaymentMethod.CASH) entry.cashAmount += p.amount;
      else if (p.method === PaymentMethod.BANK_TRANSFER)
        entry.bankTransferAmount += p.amount;
      else if (p.method === PaymentMethod.CARD) entry.cardAmount += p.amount;
      else if (p.method === PaymentMethod.OTA_COLLECT)
        entry.otaCollectAmount += p.amount;
      dailyCollectedMap.set(payDateStr, entry);
    }

    if (range === "daily17") {
      (Object.keys(revenueMap) as BookingSource[]).forEach((src) => {
        revenueMap[src].count = paidBookingSetBySource[src].size;
      });
    }

    const totalRevenue =
      range === "daily17" ? totalCollected : roomRevenue + extraChargeRevenue;

    const dailyRevenueSeries = occupancySeries.map((pt) => {
      const collected = dailyCollectedMap.get(pt.dateStr) ?? {
        collectedAmount: 0,
        cashAmount: 0,
        bankTransferAmount: 0,
        cardAmount: 0,
        otaCollectAmount: 0,
        paymentCount: 0,
      };
      return {
        dateStr: pt.dateStr,
        label: pt.label,
        fullDate: pt.fullDate,
        occupied: pt.occupied,
        occupancyRate: pt.occupancyRate,
        ...collected,
      };
    });

    const revenueBySource = (Object.keys(revenueMap) as BookingSource[]).map(
      (source) => ({
        source,
        revenue: revenueMap[source].revenue,
        count: revenueMap[source].count,
        nights: revenueMap[source].nights,
        share:
          totalRevenue > 0
            ? Math.round((revenueMap[source].revenue / totalRevenue) * 100)
            : 0,
      })
    );

    const directGroupRevenue =
      revenueMap.DIRECT.revenue +
      revenueMap.WALK_IN.revenue +
      revenueMap.FACEBOOK.revenue;
    const otaGroupRevenue =
      revenueMap.BOOKING_COM.revenue + revenueMap.AGODA.revenue;

    // 4. Dự báo 7 ngày tới
    const forecast7Days = Array.from({ length: 7 }, (_, idx) => {
      const dateStr = addDaysToDateString(todayStr, idx);
      const dayIn = fromZonedTime(`${dateStr}T14:00:00`, APP_TIMEZONE);
      const nextDateStr = addDaysToDateString(dateStr, 1);
      const dayOut = fromZonedTime(`${nextDateStr}T12:00:00`, APP_TIMEZONE);

      const occupiedRoomIds = new Set<string>();
      for (const b of bookings) {
        if (b.status === BookingStatus.CHECKED_OUT && dateStr >= todayStr) {
          continue;
        }
        if (b.checkIn < dayOut && b.checkOut > dayIn) {
          occupiedRoomIds.add(b.roomId);
        }
      }

      const bookedRooms = occupiedRoomIds.size;
      const availableRooms = Math.max(0, sellableRoomsCount - bookedRooms);
      const occupancyRate = Math.min(
        100,
        Math.round((bookedRooms / sellableRoomsCount) * 100)
      );

      return {
        dateStr,
        fullDate: formatInTimeZone(dayIn, APP_TIMEZONE, "dd/MM/yyyy"),
        bookedRooms,
        availableRooms,
        occupancyRate,
        isToday: idx === 0,
      };
    });

    // 5. Dữ liệu chuyên biệt cho Báo cáo chốt 17:00 hàng ngày
    let dailyCutoff = undefined;
    if (range === "daily17") {
      let otherIncomeTotal = 0;
      let expenseTotal = 0;
      for (const t of cashTransactions) {
        if (t.direction === CashDirection.INCOME) otherIncomeTotal += t.amount;
        else expenseTotal += t.amount;
      }

      const unpaidInHouse = inHouseBookings
        .filter((b) => b.totalAmount > b.paidAmount)
        .map((b) => ({
          id: b.id,
          bookingCode: b.bookingCode,
          roomNumber: b.room.roomNumber,
          guestName: b.guest.fullName,
          guestPhone: b.guest.phone,
          checkIn: b.checkIn,
          checkOut: b.checkOut,
          totalAmount: b.totalAmount,
          paidAmount: b.paidAmount,
          remainingAmount: b.totalAmount - b.paidAmount,
          source: b.source,
        }));

      const pendingArrivals = bookings
        .filter(
          (b) =>
            b.status === BookingStatus.CONFIRMED &&
            formatInTimeZone(b.checkIn, APP_TIMEZONE, "yyyy-MM-dd") ===
              cutoff.reportDateStr
        )
        .map((b) => ({
          id: b.id,
          bookingCode: b.bookingCode,
          roomNumber: b.room.roomNumber,
          guestName: b.guest.fullName,
          guestPhone: b.guest.phone,
          totalAmount: b.totalAmount,
          paidAmount: b.paidAmount,
          remainingAmount: Math.max(0, b.totalAmount - b.paidAmount),
          source: b.source,
        }));

      const dayIn = fromZonedTime(
        `${cutoff.reportDateStr}T14:00:00`,
        APP_TIMEZONE
      );
      const dayOut = fromZonedTime(
        `${addDaysToDateString(cutoff.reportDateStr, 1)}T12:00:00`,
        APP_TIMEZONE
      );
      const checkedInRoomIds = new Set<string>();
      const pendingRoomIds = new Set<string>();
      for (const b of bookings) {
        if (b.checkIn < dayOut && b.checkOut > dayIn) {
          if (
            b.status === BookingStatus.CHECKED_IN ||
            b.status === BookingStatus.CHECKED_OUT
          ) {
            checkedInRoomIds.add(b.roomId);
          } else if (b.status === BookingStatus.CONFIRMED) {
            pendingRoomIds.add(b.roomId);
          }
        }
      }

      const paymentEntries = periodPayments.map((p) => ({
        id: p.id,
        paidAt: p.paidAt,
        amount: p.amount,
        method: p.method,
        note: p.note,
        bookingId: p.booking.id,
        bookingCode: p.booking.bookingCode,
        roomNumber: p.booking.room.roomNumber,
        roomTypeName: p.booking.room.roomType.name,
        guestName: p.booking.guest.fullName,
        source: p.booking.source,
        status: p.booking.status,
        totalAmount: p.booking.totalAmount,
        paidAmount: p.booking.paidAmount,
      }));

      dailyCutoff = {
        reportDateStr: cutoff.reportDateStr,
        windowStartIso: cutoff.windowStart.toISOString(),
        windowEndIso: cutoff.windowEnd.toISOString(),
        windowStartLabel: cutoff.windowStartLabel,
        windowEndLabel: cutoff.windowEndLabel,
        cutoffHour: cutoff.cutoffHour,
        otherIncomeTotal,
        expenseTotal,
        netCashTotal: totalCollected + otherIncomeTotal - expenseTotal,
        checkedInRoomsCount: checkedInRoomIds.size,
        pendingRoomsCount: pendingRoomIds.size,
        paymentEntries,
        unpaidInHouse,
        pendingArrivals,
      };
    }

    return NextResponse.json({
      range,
      startDate: startStr,
      todayStr,
      totalRoomsCount,
      sellableRoomsCount,
      averageOccupancy,
      totalRevenue,
      roomRevenue,
      extraChargeRevenue,
      totalCollected,
      totalPaymentCount: periodPayments.length,
      collectedByMethod,
      directGroupRevenue,
      otaGroupRevenue,
      occupancySeries,
      dailyRevenueSeries,
      revenueBySource,
      forecast7Days,
      dailyCutoff,
    });
  } catch (error) {
    console.error("Lỗi tạo báo cáo:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu báo cáo." },
      { status: 500 }
    );
  }
}
