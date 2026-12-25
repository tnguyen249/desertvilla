import { NextRequest, NextResponse } from "next/server";
import {
  BookingError,
  deletePayment,
  updatePayment,
} from "@/services/booking.service";
import { updatePaymentSchema } from "@/lib/validations";

interface RouteParams {
  params: Promise<{ id: string; paymentId: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id, paymentId } = await params;
    const body = await request.json();
    const parsed = updatePaymentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu thanh toán không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await updatePayment(id, paymentId, parsed.data);
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi sửa thanh toán:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật giao dịch thanh toán." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id, paymentId } = await params;
    const updated = await deletePayment(id, paymentId);
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi xóa thanh toán:", error);
    return NextResponse.json(
      { error: "Không thể xóa giao dịch thanh toán." },
      { status: 500 }
    );
  }
}
