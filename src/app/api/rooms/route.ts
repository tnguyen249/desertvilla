import { NextRequest, NextResponse } from "next/server";
import { BookingStatus } from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import { getTodayVnDateString } from "@/services/booking.service";
import { createRoomSchema } from "@/lib/validations";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";

export async function GET() {
  try {
    const todayStr = getTodayVnDateString();
    const todayStart = fromZonedTime(`${todayStr}T00:00:00`, APP_TIMEZONE);
    const todayEnd = fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);

    const [rooms, arrivalsToday, inHouseBookings] = await Promise.all([
      prisma.room.findMany({
        include: { roomType: true },
        orderBy: [{ zone: "asc" }, { roomNumber: "asc" }],
      }),
      prisma.booking.findMany({
        where: {
          status: BookingStatus.CONFIRMED,
          checkIn: { gte: todayStart, lte: todayEnd },
        },
        select: {
          roomId: true,
          guest: { select: { fullName: true } },
        },
      }),
      prisma.booking.findMany({
        where: {
          status: BookingStatus.CHECKED_IN,
        },
        select: {
          roomId: true,
          guest: { select: { fullName: true } },
        },
      }),
    ]);

    const arrivalMap = new Map(
      arrivalsToday.map((b) => [b.roomId, b.guest.fullName])
    );
    const inHouseMap = new Map(
      inHouseBookings.map((b) => [b.roomId, b.guest.fullName])
    );

    const enriched = rooms.map((room) => ({
      ...room,
      hasArrivalToday: arrivalMap.has(room.id),
      arrivalGuestName: arrivalMap.get(room.id) ?? null,
      isInHouse: inHouseMap.has(room.id),
      inHouseGuestName: inHouseMap.get(room.id) ?? null,
    }));

    return NextResponse.json(enriched);
  } catch (error) {
    console.error("Lỗi lấy danh sách phòng:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách phòng." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    if (isAuthConfigured()) {
      const user = await getCurrentUserRole();
      if (!user || !isManagerOrAdmin(user.role)) {
        return NextResponse.json(
          { error: "Chỉ Quản lý / Quản trị viên mới được thêm phòng mới." },
          { status: 403 }
        );
      }
    }

    const body = await request.json();
    const parsed = createRoomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu phòng không hợp lệ." },
        { status: 400 }
      );
    }

    const created = await prisma.room.create({
      data: {
        roomNumber: parsed.data.roomNumber,
        zone: parsed.data.zone,
        roomTypeId: parsed.data.roomTypeId,
      },
      include: { roomType: true },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Lỗi tạo phòng mới:", error);
    return NextResponse.json(
      { error: "Không thể tạo phòng (có thể số phòng đã tồn tại)." },
      { status: 500 }
    );
  }
}
