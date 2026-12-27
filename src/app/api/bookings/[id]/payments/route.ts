import { NextRequest, NextResponse } from "next/server";
import {
  ApprovalRequestType,
  AuditSeverity,
  PaymentType,
  UserRole,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BookingError, addPayment } from "@/services/booking.service";
import { createPaymentSchema } from "@/lib/validations";
import { getCurrentUserRole } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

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
        {
          error:
            parsed.error.issues[0]?.message ?? "Dữ liệu thanh toán không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const user = await getCurrentUserRole();
    const paymentType = parsed.data.type ?? PaymentType.PAYMENT;

    // Zero-Trust: Chỉ ADMIN mới được trực tiếp tạo REFUND (hoàn tiền) hoặc DEBT (ghi nợ)
    if (
      (paymentType === PaymentType.REFUND || paymentType === PaymentType.DEBT) &&
      user &&
      user.role !== UserRole.ADMIN
    ) {
      const reqType =
        paymentType === PaymentType.REFUND
          ? ApprovalRequestType.REFUND
          : ApprovalRequestType.DEBT_APPROVAL;
      const approval = await prisma.approvalRequest.create({
        data: {
          requestType: reqType,
          entityType: "PAYMENT",
          entityId: id,
          requestedById: user.id,
          requestedByEmail: user.email,
          reason: `Đề xuất ${paymentType === PaymentType.REFUND ? "hoàn tiền" : "ghi nợ"} ${parsed.data.amount.toLocaleString("vi-VN")} ₫ (${parsed.data.method})${parsed.data.note ? ` — ${parsed.data.note}` : ""}`,
          payload: {
            bookingId: id,
            amount: parsed.data.amount,
            type: paymentType,
            method: parsed.data.method,
            note: parsed.data.note ?? null,
          },
        },
      });
      await writeAuditLog({
        request,
        severity: AuditSeverity.CRITICAL,
        action: "APPROVAL_REQUEST_CREATE",
        entityType: "APPROVAL_REQUEST",
        entityId: approval.id,
        summary: `Yêu cầu ADMIN duyệt ${paymentType === PaymentType.REFUND ? "hoàn tiền" : "ghi nợ"} ${parsed.data.amount.toLocaleString("vi-VN")} ₫`,
        newValue: parsed.data,
      });
      return NextResponse.json(
        {
          error: `Chỉ Quản trị viên (ADMIN) mới được duyệt ${paymentType === PaymentType.REFUND ? "hoàn tiền" : "cho khách ghi nợ"}. Đã gửi yêu cầu chờ ADMIN phê duyệt.`,
          approvalRequestId: approval.id,
          approvalStatus: approval.status,
        },
        { status: 403 }
      );
    }

    const updated = await addPayment(id, parsed.data);
    await writeAuditLog({
      request,
      severity:
        paymentType === PaymentType.REFUND || paymentType === PaymentType.DEBT
          ? AuditSeverity.CRITICAL
          : AuditSeverity.INFO,
      action:
        paymentType === PaymentType.DEPOSIT
          ? "PAYMENT_DEPOSIT_ADD"
          : paymentType === PaymentType.REFUND
            ? "PAYMENT_REFUND_ADD"
            : paymentType === PaymentType.DEBT
              ? "PAYMENT_DEBT_ADD"
              : "PAYMENT_ADD",
      entityType: "PAYMENT",
      entityId: id,
      summary: `[${paymentType}] ${parsed.data.amount.toLocaleString("vi-VN")} ₫ (${parsed.data.method}) cho đơn ${updated?.bookingCode ?? id}`,
      newValue: parsed.data,
    });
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
