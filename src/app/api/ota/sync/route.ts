import { NextRequest, NextResponse } from "next/server";
import { BookingError } from "@/services/booking.service";
import { syncAllRoomsIcal, syncRoomIcal } from "@/services/ota-sync.service";
import { checkPrivilegedApiAccess } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const access = await checkPrivilegedApiAccess();
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status }
    );
  }
  try {
    let roomId: string | undefined;
    try {
      const body = await request.json();
      if (body && typeof body.roomId === "string" && body.roomId.trim() !== "") {
        roomId = body.roomId.trim();
      }
    } catch {
      // Cho phép POST không có body để đồng bộ toàn bộ phòng
    }

    if (roomId) {
      const roomResult = await syncRoomIcal(roomId);
      return NextResponse.json({
        summary: {
          syncedRooms: 1,
          created: roomResult.created,
          updated: roomResult.updated,
          cancelled: roomResult.cancelled,
          alerts: roomResult.alerts,
          errors: roomResult.error ? 1 : 0,
        },
        results: [roomResult],
      });
    }

    const result = await syncAllRoomsIcal();
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi đồng bộ OTA thủ công:", error);
    return NextResponse.json(
      { error: "Không thể thực hiện đồng bộ OTA. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
