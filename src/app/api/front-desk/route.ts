import { NextRequest, NextResponse } from "next/server";
import { BookingStatus } from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import { getTodayVnDateString } from "@/services/booking.service";

const bookingInclude = {
  room: { include: { roomType: true } },
  guest: true,
  extraCharges: { orderBy: { createdAt: "asc" as const } },
  payments: { orderBy: { paidAt: "asc" as const } },
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim();

    const todayStr = getTodayVnDateString();
    const todayStart = fromZonedTime(`${todayStr}T00:00:00`, APP_TIMEZONE);
    const todayEnd = fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);

    const [arrivalsToday, departuresToday, inHouse, rooms, searchResults] =
      await Promise.all([
        prisma.booking.findMany({
          where: {
            status: BookingStatus.CONFIRMED,
            checkIn: { gte: todayStart, lte: todayEnd },
          },
          include: bookingInclude,
          orderBy: [{ checkIn: "asc" }, { room: { roomNumber: "asc" } }],
        }),
        prisma.booking.findMany({
          where: {
            status: { in: [BookingStatus.CHECKED_IN, BookingStatus.CONFIRMED] },
            checkOut: { gte: todayStart, lte: todayEnd },
          },
          include: bookingInclude,
          orderBy: [{ checkOut: "asc" }, { room: { roomNumber: "asc" } }],
        }),
        prisma.booking.findMany({
          where: { status: BookingStatus.CHECKED_IN },
          include: bookingInclude,
          orderBy: { room: { roomNumber: "asc" } },
        }),
        prisma.room.findMany({
          include: { roomType: true },
          orderBy: [{ zone: "asc" }, { roomNumber: "asc" }],
        }),
        q.length >= 1
          ? prisma.booking.findMany({
              where: {
                OR: [
                  { bookingCode: { contains: q, mode: "insensitive" } },
                  { guest: { fullName: { contains: q, mode: "insensitive" } } },
                  { guest: { phone: { contains: q, mode: "insensitive" } } },
                  { guest: { idNumber: { contains: q, mode: "insensitive" } } },
                  { room: { roomNumber: { contains: q, mode: "insensitive" } } },
                ],
              },
              include: bookingInclude,
              orderBy: { checkIn: "desc" },
              take: 30,
            })
          : Promise.resolve([]),
      ]);

    return NextResponse.json({
      todayStr,
      arrivalsToday,
      departuresToday,
      inHouse,
      rooms,
      searchResults,
    });
  } catch (error) {
    console.error("Lỗi tải bảng điều khiển lễ tân:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu lễ tân hôm nay." },
      { status: 500 }
    );
  }
}
