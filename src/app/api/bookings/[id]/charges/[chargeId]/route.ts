import { NextRequest, NextResponse } from "next/server";
import { ChargeStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  BookingError,
  deleteExtraCharge,
  updateExtraCharge,
} from "@/services/booking.service";
import { updateExtraChargeSchema } from "@/lib/validations";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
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
        {
          error:
            parsed.error.issues[0]?.message ?? "Dữ liệu phụ thu không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const oldCharge = await prisma.extraCharge.findFirst({
      where: { id: chargeId, bookingId: id },
      select: {
        itemName: true,
        quantity: true,
        unitPrice: true,
        totalPrice: true,
        status: true,
      },
    });
    if (!oldCharge) {
      return NextResponse.json(
        { error: "Không tìm thấy khoản phụ thu cần sửa." },
        { status: 404 }
      );
    }

    const user = await getCurrentUserRole();
    const isRestrictedStaff = user && !isManagerOrAdmin(user.role);
    if (isRestrictedStaff) {
      const isVoiding = parsed.data.status === ChargeStatus.VOIDED;
      const isReducingPrice =
        parsed.data.unitPrice !== undefined &&
        parsed.data.unitPrice < oldCharge.unitPrice;
      const isReducingQty =
        parsed.data.quantity !== undefined &&
        parsed.data.quantity < oldCharge.quantity;

      if (isVoiding || isReducingPrice || isReducingQty) {
        return NextResponse.json(
          {
            error:
              "Chỉ Quản lý / Quản trị viên mới được hủy món F&B hoặc giảm giá/số lượng phụ thu. Vui lòng gửi yêu cầu phê duyệt.",
          },
          { status: 403 }
        );
      }
    }

    const updated = await updateExtraCharge(id, chargeId, parsed.data);
    await writeAuditLog({
      request,
      action:
        parsed.data.status === ChargeStatus.VOIDED
          ? "CHARGE_VOID"
          : parsed.data.status === ChargeStatus.SERVED
            ? "CHARGE_SERVED"
            : "CHARGE_UPDATE",
      entityType: "EXTRA_CHARGE",
      entityId: chargeId,
      summary: `Cập nhật phụ thu "${oldCharge.itemName}" của đơn ${updated?.bookingCode ?? id}`,
      oldValue: oldCharge,
      newValue: parsed.data,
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

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await getCurrentUserRole();
    if (isAuthConfigured() && !user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để thực hiện thao tác này." },
        { status: 401 }
      );
    }
    if (user && !isManagerOrAdmin(user.role)) {
      return NextResponse.json(
        {
          error:
            "Chỉ Quản lý / Quản trị viên mới được xóa phụ thu / hủy món F&B. Vui lòng gửi yêu cầu phê duyệt.",
        },
        { status: 403 }
      );
    }

    const { id, chargeId } = await params;
    const oldCharge = await prisma.extraCharge.findFirst({
      where: { id: chargeId, bookingId: id },
      select: {
        itemName: true,
        quantity: true,
        unitPrice: true,
        totalPrice: true,
        status: true,
      },
    });
    const updated = await deleteExtraCharge(id, chargeId);
    await writeAuditLog({
      request,
      action: "CHARGE_DELETE",
      entityType: "EXTRA_CHARGE",
      entityId: chargeId,
      summary: `Xóa phụ thu "${oldCharge?.itemName ?? chargeId}" khỏi đơn ${updated?.bookingCode ?? id}`,
      oldValue: oldCharge ?? null,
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
