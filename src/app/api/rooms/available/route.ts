import { NextRequest, NextResponse } from "next/server";
import { BookingStatus, HousekeepingStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  toCheckInDateTime,
  toCheckOutDateTime,
} from "@/services/booking.service";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const checkIn = searchParams.get("checkIn") ?? "";
    const checkOut = searchParams.get("checkOut") ?? "";

    if (!DATE_PATTERN.test(checkIn) || !DATE_PATTERN.test(checkOut)) {
      return NextResponse.json(
        { error: "Định dạng ngày nhận/trả phòng không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const checkInUtc = toCheckInDateTime(checkIn);
    const checkOutUtc = toCheckOutDateTime(checkOut);

    if (checkOutUtc <= checkInUtc) {
      return NextResponse.json(
        { error: "Ngày trả phòng phải sau ngày nhận phòng." },
        { status: 400 }
      );
    }

    const [allRooms, conflictingBookings] = await Promise.all([
      prisma.room.findMany({
        include: { roomType: true },
        orderBy: [{ zone: "asc" }, { roomNumber: "asc" }],
      }),
      prisma.booking.findMany({
        where: {
          status: {
            notIn: [
              BookingStatus.CANCELLED,
              BookingStatus.NO_SHOW,
              BookingStatus.CHECKED_OUT,
            ],
          },
          checkIn: { lt: checkOutUtc },
          checkOut: { gt: checkInUtc },
        },
        select: { roomId: true },
      }),
    ]);

    const occupiedRoomIds = new Set(conflictingBookings.map((b) => b.roomId));
    const maintenanceCount = allRooms.filter(
      (r) =>
        r.housekeepingStatus === HousekeepingStatus.MAINTENANCE ||
        r.housekeepingStatus === HousekeepingStatus.OOO
    ).length;
    const availableRooms = allRooms.filter(
      (room) =>
        !occupiedRoomIds.has(room.id) &&
        room.housekeepingStatus !== HousekeepingStatus.MAINTENANCE &&
        room.housekeepingStatus !== HousekeepingStatus.OOO
    );

    return NextResponse.json({
      rooms: availableRooms,
      totalRooms: allRooms.length,
      availableCount: availableRooms.length,
      occupiedCount: occupiedRoomIds.size,
      maintenanceCount,
      checkIn,
      checkOut,
    });
  } catch (error) {
    console.error("Lỗi kiểm tra phòng trống:", error);
    return NextResponse.json(
      { error: "Không thể kiểm tra danh sách phòng trống." },
      { status: 500 }
    );
  }
}
