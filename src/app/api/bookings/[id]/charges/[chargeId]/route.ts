import { NextRequest, NextResponse } from "next/server";
import {
  BookingError,
  deleteExtraCharge,
  updateExtraCharge,
} from "@/services/booking.service";
import { updateExtraChargeSchema } from "@/lib/validations";
import { writeAuditLog } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string; chargeId: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id, chargeId } = await params;
    const body = await request.json();
    const parsed = updateExtraChargeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu phụ thu không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await updateExtraCharge(id, chargeId, parsed.data);
    await writeAuditLog({
      action: "CHARGE_UPDATE",
      entityType: "EXTRA_CHARGE",
      entityId: chargeId,
      summary: `Cập nhật phụ thu (ID: ${chargeId}) của đơn ${updated?.bookingCode ?? id}`,
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi sửa phụ thu:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật phụ thu." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id, chargeId } = await params;
    const updated = await deleteExtraCharge(id, chargeId);
    await writeAuditLog({
      action: "CHARGE_DELETE",
      entityType: "EXTRA_CHARGE",
      entityId: chargeId,
      summary: `Xóa phụ thu (ID: ${chargeId}) khỏi đơn ${updated?.bookingCode ?? id}`,
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("Lỗi xóa phụ thu:", error);
    return NextResponse.json(
      { error: "Không thể xóa phụ thu." },
      { status: 500 }
    );
  }
}
