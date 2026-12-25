import { NextRequest, NextResponse } from "next/server";
import { BookingError } from "@/services/booking.service";
import {
  bookingEmailWebhookSchema,
  processBookingEmailWebhook,
} from "@/services/ota-sync.service";

export async function POST(request: NextRequest) {
  const apiKey = process.env.WEBHOOK_API_KEY;
  const incomingKey = request.headers.get("x-api-key");

  if (!apiKey || incomingKey !== apiKey) {
    return NextResponse.json(
      { error: "Khóa xác thực x-api-key không hợp lệ." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const parsed = bookingEmailWebhookSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Dữ liệu webhook không hợp lệ.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const result = await processBookingEmailWebhook(parsed.data);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi webhook booking-email:", error);
    return NextResponse.json(
      { error: "Không thể xử lý webhook đặt phòng." },
      { status: 500 }
    );
  }
}
