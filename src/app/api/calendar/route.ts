import { NextRequest, NextResponse } from "next/server";
import { getCalendarData } from "@/services/booking.service";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("start") ?? undefined;
    const daysParam = Number(searchParams.get("days") ?? 7);
    const zone = searchParams.get("zone") ?? undefined;
    const roomTypeId = searchParams.get("roomTypeId") ?? undefined;

    const data = await getCalendarData({
      startDate,
      days: daysParam,
      zone,
      roomTypeId,
    });

    return NextResponse.json(data);
  } catch (error) {
    console.error("Lỗi tải dữ liệu lịch phòng:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu lịch phòng. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
