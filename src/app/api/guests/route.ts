import { NextRequest, NextResponse } from "next/server";
import { searchGuests } from "@/services/booking.service";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? "";
    const guests = await searchGuests(q);
    return NextResponse.json({ guests });
  } catch (error) {
    console.error("Lỗi tìm kiếm khách quen:", error);
    return NextResponse.json(
      { error: "Không thể tìm kiếm khách hàng." },
      { status: 500 }
    );
  }
}
