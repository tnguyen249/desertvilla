import { NextRequest, NextResponse } from "next/server";
import { BookingStatus, HousekeepingStatus } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import {
  toCheckInDateTime,
  toCheckOutDateTime,
} from "@/services/booking.service";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function addDaysStr(dateStr: string, offset: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

function parseDaysParam(rawDays: string | null, rawMode: string | null): 7 | 14 | 30 {
  if (rawDays === "7" || rawMode === "week") return 7;
  if (rawDays === "30" || rawMode === "month") return 30;
  return 14;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const days = parseDaysParam(searchParams.get("days"), searchParams.get("mode"));
    const todayStr = formatInTimeZone(new Date(), APP_TIMEZONE, "yyyy-MM-dd");
    const rawAnchor = searchParams.get("anchor") ?? todayStr;
    const anchor = DATE_PATTERN.test(rawAnchor) ? rawAnchor : todayStr;

    const dateList = Array.from({ length: days }, (_, idx) =>
      addDaysStr(anchor, idx)
    );
    const firstDate = dateList[0];
    const lastDate = dateList[dateList.length - 1];
    const fmtShort = (s: string) => {
      const [y, m, d] = s.split("-");
      return `${d}/${m}/${y}`;
    };
    const label = `${fmtShort(firstDate)} – ${fmtShort(lastDate)}`;

    const rangeStart = toCheckInDateTime(firstDate);
    const rangeEnd = toCheckOutDateTime(addDaysStr(lastDate, 1));

    const [roomTypes, bookings] = await Promise.all([
      prisma.roomType.findMany({
        include: {
          rooms: {
            where: {
              housekeepingStatus: {
                notIn: [HousekeepingStatus.MAINTENANCE, HousekeepingStatus.OOO],
              },
            },
            select: { id: true },
          },
        },
        orderBy: [{ basePrice: "asc" }, { name: "asc" }],
      }),
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          checkIn: { lt: rangeEnd },
          checkOut: { gt: rangeStart },
        },
        select: {
          roomId: true,
          status: true,
          checkIn: true,
          checkOut: true,
        },
      }),
    ]);

    const dayBoundaries = dateList.map((dateStr) => ({
      dateStr,
      nightStart: toCheckInDateTime(dateStr).getTime(),
      nightEnd: toCheckOutDateTime(addDaysStr(dateStr, 1)).getTime(),
    }));

    const roomTypeRows = roomTypes.map((rt) => {
      const roomIds = new Set(rt.rooms.map((r) => r.id));
      const total = roomIds.size;

      const daily = dayBoundaries.map(({ dateStr, nightStart, nightEnd }) => {
        const occupiedIds = new Set<string>();
        for (const booking of bookings) {
          if (!roomIds.has(booking.roomId)) continue;
          // Đơn đã trả phòng sớm không còn chiếm phòng cho ngày hôm nay và tương lai
          if (booking.status === BookingStatus.CHECKED_OUT && dateStr >= todayStr) {
            continue;
          }
          const bIn = booking.checkIn.getTime();
          const bOut = booking.checkOut.getTime();
          if (bIn < nightEnd && bOut > nightStart) {
            occupiedIds.add(booking.roomId);
          }
        }
        const occupied = occupiedIds.size;
        return {
          date: dateStr,
          total,
          occupied,
          available: Math.max(0, total - occupied),
        };
      });

      const totalRoomNights = total * dateList.length;
      const occupiedRoomNights = daily.reduce((sum, d) => sum + d.occupied, 0);
      const availableRoomNights = Math.max(
        0,
        totalRoomNights - occupiedRoomNights
      );
      const occupancyRate =
        totalRoomNights > 0
          ? Math.round((occupiedRoomNights / totalRoomNights) * 100)
          : 0;

      return {
        roomTypeId: rt.id,
        name: rt.name,
        basePrice: rt.basePrice,
        roomCount: total,
        totalRoomNights,
        occupiedRoomNights,
        availableRoomNights,
        occupancyRate,
        daily,
      };
    });

    const grandTotalRooms = roomTypeRows.reduce(
      (sum, row) => sum + row.roomCount,
      0
    );
    const grandTotalNights = grandTotalRooms * dateList.length;
    const grandOccupiedNights = roomTypeRows.reduce(
      (sum, row) => sum + row.occupiedRoomNights,
      0
    );
    const grandAvailableNights = Math.max(
      0,
      grandTotalNights - grandOccupiedNights
    );
    const grandOccupancyRate =
      grandTotalNights > 0
        ? Math.round((grandOccupiedNights / grandTotalNights) * 100)
        : 0;

    const grandDaily = dateList.map((dateStr, idx) => {
      const occupied = roomTypeRows.reduce(
        (sum, row) => sum + (row.daily[idx]?.occupied ?? 0),
        0
      );
      const total = roomTypeRows.reduce(
        (sum, row) => sum + (row.daily[idx]?.total ?? 0),
        0
      );
      return {
        date: dateStr,
        total,
        occupied,
        available: Math.max(0, total - occupied),
      };
    });

    return NextResponse.json({
      days,
      anchor,
      todayStr,
      label,
      daysCount: dateList.length,
      dates: dateList,
      roomTypes: roomTypeRows,
      totals: {
        roomCount: grandTotalRooms,
        totalRoomNights: grandTotalNights,
        occupiedRoomNights: grandOccupiedNights,
        availableRoomNights: grandAvailableNights,
        occupancyRate: grandOccupancyRate,
        daily: grandDaily,
      },
    });
  } catch (error) {
    console.error("Lỗi thống kê phòng trống:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu thống kê phòng trống." },
      { status: 500 }
    );
  }
}
