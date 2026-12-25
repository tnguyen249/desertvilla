import { NextRequest, NextResponse } from "next/server";
import { BookingError, addPayment } from "@/services/booking.service";
import { createPaymentSchema } from "@/lib/validations";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = createPaymentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu thanh toán không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await addPayment(id, parsed.data);
    return NextResponse.json(updated, { status: 201 });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi ghi nhận thanh toán:", error);
    return NextResponse.json(
      { error: "Không thể ghi nhận thanh toán. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
