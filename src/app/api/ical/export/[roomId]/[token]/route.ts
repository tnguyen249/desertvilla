import { NextRequest, NextResponse } from "next/server";
import { BookingError } from "@/services/booking.service";
import { exportRoomIcal } from "@/services/ota-sync.service";

interface RouteParams {
  params: Promise<{ roomId: string; token: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { roomId, token } = await params;
    const icsContent = await exportRoomIcal(roomId, token);

    return new NextResponse(icsContent, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `inline; filename="desertvilla-${roomId}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi xuất iCal:", error);
    return NextResponse.json(
      { error: "Không thể xuất dữ liệu iCal." },
      { status: 500 }
    );
  }
}
