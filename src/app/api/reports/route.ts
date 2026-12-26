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
  getTodayVnDateString,
} from "@/services/booking.service";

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
  try {
    const { searchParams } = new URL(request.url);
    const rawRange = searchParams.get("range");
    const range: "day" | "week" | "month" =
      rawRange === "day" ? "day" : rawRange === "month" ? "month" : "week";
    const totalDays = range === "day" ? 1 : range === "month" ? 30 : 7;

    const todayStr = getTodayVnDateString();
    const startStr = addDaysToDateString(todayStr, -(totalDays - 1));
    const forecastEndStr = addDaysToDateString(todayStr, 7);

    const periodStart = fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
    const periodEnd = fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);
    const queryEnd = fromZonedTime(`${forecastEndStr}T23:59:59`, APP_TIMEZONE);

    const [rooms, bookings, periodPayments] = await Promise.all([
      prisma.room.findMany({
        select: { id: true, housekeepingStatus: true },
      }),
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          checkIn: { lt: queryEnd },
          checkOut: { gt: periodStart },
        },
        select: {
          id: true,
          roomId: true,
          checkIn: true,
          checkOut: true,
          roomPrice: true,
          totalAmount: true,
          paidAmount: true,
          source: true,
          status: true,
          extraCharges: {
            where: {
              createdAt: { gte: periodStart, lte: periodEnd },
            },
            select: { totalPrice: true },
          },
        },
      }),
      // Doanh thu thực thu theo ngày thanh toán Payment.paidAt (Cash-basis)
      prisma.payment.findMany({
        where: {
          paidAt: { gte: periodStart, lte: periodEnd },
          booking: {
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
        },
        select: {
          amount: true,
          method: true,
          paidAt: true,
        },
      }),
    ]);

    const sellableRoomsCount = Math.max(
      1,
      rooms.filter((r) => r.housekeepingStatus !== HousekeepingStatus.MAINTENANCE)
        .length
    );
    const totalRoomsCount = rooms.length;

    // 1. Biểu đồ công suất phòng (Occupancy Rate %) theo tuần/tháng vừa qua
    const occupancySeries = Array.from({ length: totalDays }, (_, idx) => {
      const dateStr = addDaysToDateString(startStr, idx);
      const dayIn = fromZonedTime(`${dateStr}T14:00:00`, APP_TIMEZONE);
      const nextDateStr = addDaysToDateString(dateStr, 1);
      const dayOut = fromZonedTime(`${nextDateStr}T12:00:00`, APP_TIMEZONE);

      const occupiedRoomIds = new Set<string>();
      for (const b of bookings) {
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
      occupancySeries.length > 0
        ? Math.round(
            occupancySeries.reduce((sum, item) => sum + item.occupancyRate, 0) /
              occupancySeries.length
          )
        : 0;

    // 2. Doanh thu phòng phân bổ theo số đêm thực tế trong kỳ + phụ thu phát sinh trong kỳ (Accrual)
    const revenueMap: Record<BookingSource, { revenue: number; count: number; nights: number }> = {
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
        todayStr
      );
      const extraInPeriod = b.extraCharges.reduce(
        (sum, c) => sum + c.totalPrice,
        0
      );

      if (nightsInPeriod > 0 || extraInPeriod > 0) {
        const bookingRoomRev = nightsInPeriod * b.roomPrice;
        const bookingTotalRev = bookingRoomRev + extraInPeriod;
        revenueMap[b.source].revenue += bookingTotalRev;
        revenueMap[b.source].nights += nightsInPeriod;
        revenueMap[b.source].count += 1;
        roomRevenue += bookingRoomRev;
        extraChargeRevenue += extraInPeriod;
      }
    }

    const totalRevenue = roomRevenue + extraChargeRevenue;

    // 3. Doanh thu thực thu theo Payment.paidAt (Cash-basis - khách thanh toán trước khi nhận phòng)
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
    for (const p of periodPayments) {
      collectedByMethod[p.method] += p.amount;
      totalCollected += p.amount;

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

    // 4. Bảng dự báo số phòng trống 7 ngày tới (kể từ hôm nay)
    const forecast7Days = Array.from({ length: 7 }, (_, idx) => {
      const dateStr = addDaysToDateString(todayStr, idx);
      const dayIn = fromZonedTime(`${dateStr}T14:00:00`, APP_TIMEZONE);
      const nextDateStr = addDaysToDateString(dateStr, 1);
      const dayOut = fromZonedTime(`${nextDateStr}T12:00:00`, APP_TIMEZONE);

      const occupiedRoomIds = new Set<string>();
      for (const b of bookings) {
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
    });
  } catch (error) {
    console.error("Lỗi tạo báo cáo:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu báo cáo." },
      { status: 500 }
    );
  }
}
