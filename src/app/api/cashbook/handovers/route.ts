import { NextRequest, NextResponse } from "next/server";
import { BookingStatus, CashDirection, PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createShiftHandoverSchema } from "@/lib/validations";

export async function GET() {
  try {
    const handovers = await prisma.shiftHandover.findMany({
      orderBy: { closedAt: "desc" },
      take: 30,
    });
    return NextResponse.json(handovers);
  } catch (error) {
    console.error("Lỗi tải lịch sử chốt ca:", error);
    return NextResponse.json(
      { error: "Không thể tải lịch sử chốt ca." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createShiftHandoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu chốt ca không hợp lệ." },
        { status: 400 }
      );
    }

    const openedAt = new Date(parsed.data.openedAt);
    const closedAt = new Date();
    if (Number.isNaN(openedAt.getTime())) {
      return NextResponse.json(
        { error: "Thời gian bắt đầu ca không hợp lệ." },
        { status: 400 }
      );
    }

    const [payments, cashTransactions] = await Promise.all([
      prisma.payment.findMany({
        where: {
          paidAt: { gte: openedAt, lte: closedAt },
          booking: {
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
        },
        select: { amount: true, method: true },
      }),
      prisma.cashTransaction.findMany({
        where: {
          occurredAt: { gte: openedAt, lte: closedAt },
          method: PaymentMethod.CASH,
        },
        select: { direction: true, amount: true },
      }),
    ]);

    const totals: Record<PaymentMethod, number> = {
      CASH: 0,
      BANK_TRANSFER: 0,
      CARD: 0,
      OTA_COLLECT: 0,
    };
    for (const p of payments) {
      totals[p.method] += p.amount;
    }

    let expenseCashTotal = 0;
    for (const t of cashTransactions) {
      if (t.direction === CashDirection.INCOME) {
        totals.CASH += t.amount;
      } else {
        expenseCashTotal += t.amount;
      }
    }

    const handover = await prisma.shiftHandover.create({
      data: {
        shiftName: parsed.data.shiftName,
        staffName: parsed.data.staffName,
        openedAt,
        closedAt,
        cashTotal: totals.CASH,
        bankTransferTotal: totals.BANK_TRANSFER,
        cardTotal: totals.CARD,
        otaCollectTotal: totals.OTA_COLLECT,
        expenseCashTotal,
        openingCash: parsed.data.openingCash,
        closingCash: parsed.data.closingCash,
        note: parsed.data.note || null,
      },
    });

    return NextResponse.json(handover, { status: 201 });
  } catch (error) {
    console.error("Lỗi tạo biên bản chốt ca:", error);
    return NextResponse.json(
      { error: "Không thể lưu biên bản chốt ca." },
      { status: 500 }
    );
  }
}
