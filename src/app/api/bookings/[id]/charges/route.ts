import { NextRequest, NextResponse } from "next/server";
import { BookingError, addExtraCharge } from "@/services/booking.service";
import { createExtraChargeSchema } from "@/lib/validations";
import { writeAuditLog } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = createExtraChargeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu phụ thu không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await addExtraCharge(id, parsed.data);
    await writeAuditLog({
      action: "CHARGE_ADD",
      entityType: "EXTRA_CHARGE",
      entityId: id,
      summary: `Thêm phụ thu "${parsed.data.itemName}" (${parsed.data.quantity} × ${parsed.data.unitPrice.toLocaleString("vi-VN")} ₫) cho đơn ${updated?.bookingCode ?? id}`,
    });
    return NextResponse.json(updated, { status: 201 });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi thêm phụ thu:", error);
    return NextResponse.json(
      { error: "Không thể thêm phụ thu. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
