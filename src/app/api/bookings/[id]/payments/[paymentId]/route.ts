import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  BookingError,
  deletePayment,
  updatePayment,
} from "@/services/booking.service";
import { updatePaymentSchema } from "@/lib/validations";
import {
  getCurrentUserRole,
  isAuthConfigured,
  isManagerOrAdmin,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string; paymentId: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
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
            "Chỉ Quản lý / Quản trị viên mới được chỉnh sửa giao dịch thanh toán đã thu. Vui lòng gửi yêu cầu phê duyệt.",
        },
        { status: 403 }
      );
    }

    const { id, paymentId } = await params;
    const body = await request.json();
    const parsed = updatePaymentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dữ liệu thanh toán không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const oldPayment = await prisma.payment.findFirst({
      where: { id: paymentId, bookingId: id },
      select: { amount: true, method: true, note: true },
    });

    const updated = await updatePayment(id, paymentId, parsed.data);
    await writeAuditLog({
      request,
      action: "PAYMENT_UPDATE",
      entityType: "PAYMENT",
      entityId: paymentId,
      summary: `Sửa giao dịch thanh toán đơn ${updated?.bookingCode ?? id} (${parsed.data.amount !== undefined ? `${parsed.data.amount.toLocaleString("vi-VN")} ₫` : "cập nhật ghi chú/phương thức"})`,
      oldValue: oldPayment ?? null,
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
    console.error("Lỗi sửa thanh toán:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật giao dịch thanh toán." },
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
            "Chỉ Quản lý / Quản trị viên mới được xóa giao dịch thanh toán đã thu.",
        },
        { status: 403 }
      );
    }

    const { id, paymentId } = await params;
    const oldPayment = await prisma.payment.findFirst({
      where: { id: paymentId, bookingId: id },
      select: { amount: true, method: true, note: true, paidAt: true },
    });
    const updated = await deletePayment(id, paymentId);
    await writeAuditLog({
      request,
      action: "PAYMENT_DELETE",
      entityType: "PAYMENT",
      entityId: paymentId,
      summary: `Xóa giao dịch thanh toán (ID: ${paymentId}) khỏi đơn ${updated?.bookingCode ?? id}`,
      oldValue: oldPayment
        ? { ...oldPayment, paidAt: oldPayment.paidAt.toISOString() }
        : null,
    });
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
