import { NextRequest, NextResponse } from "next/server";
import { BookingSource, BookingStatus, HousekeepingStatus } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import {
  addDaysToDateString,
  getTodayVnDateString,
} from "@/services/booking.service";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") === "month" ? "month" : "week";
    const totalDays = range === "month" ? 30 : 7;

    const todayStr = getTodayVnDateString();
    const startStr = addDaysToDateString(todayStr, -(totalDays - 1));
    const forecastEndStr = addDaysToDateString(todayStr, 7);

    const queryStart = fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
    const queryEnd = fromZonedTime(`${forecastEndStr}T23:59:59`, APP_TIMEZONE);

    const [rooms, bookings] = await Promise.all([
      prisma.room.findMany({
        select: { id: true, housekeepingStatus: true },
      }),
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          checkIn: { lt: queryEnd },
          checkOut: { gt: queryStart },
        },
        select: {
          id: true,
          roomId: true,
          checkIn: true,
          checkOut: true,
          totalAmount: true,
          paidAmount: true,
          source: true,
          status: true,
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

    // 2. Doanh thu theo nguồn trong khoảng đã chọn
    const periodStart = fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
    const periodEnd = fromZonedTime(`${todayStr}T23:59:59`, APP_TIMEZONE);

    const revenueMap: Record<BookingSource, { revenue: number; count: number }> = {
      DIRECT: { revenue: 0, count: 0 },
      BOOKING_COM: { revenue: 0, count: 0 },
      AGODA: { revenue: 0, count: 0 },
      WALK_IN: { revenue: 0, count: 0 },
      FACEBOOK: { revenue: 0, count: 0 },
    };

    let totalRevenue = 0;
    let totalCollected = 0;

    for (const b of bookings) {
      if (b.checkIn < periodEnd && b.checkOut > periodStart) {
        revenueMap[b.source].revenue += b.totalAmount;
        revenueMap[b.source].count += 1;
        totalRevenue += b.totalAmount;
        totalCollected += b.paidAmount;
      }
    }

    const revenueBySource = (Object.keys(revenueMap) as BookingSource[]).map(
      (source) => ({
        source,
        revenue: revenueMap[source].revenue,
        count: revenueMap[source].count,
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

    // 3. Bảng dự báo số phòng trống 7 ngày tới (kể từ hôm nay)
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
      totalCollected,
      directGroupRevenue,
      otaGroupRevenue,
      occupancySeries,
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
