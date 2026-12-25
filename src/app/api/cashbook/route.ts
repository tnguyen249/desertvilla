import { NextRequest, NextResponse } from "next/server";
import { BookingStatus, CashDirection, PaymentMethod } from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import {
  addDaysToDateString,
  getTodayVnDateString,
} from "@/services/booking.service";
import { createCashTransactionSchema } from "@/lib/validations";
import { getCurrentUserRole } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") === "month" ? "month" : "today";

    const todayStr = getTodayVnDateString();
    const startStr =
      range === "month" ? addDaysToDateString(todayStr, -29) : todayStr;
    const startAt = fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
    const endAt = fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);

    const [transactions, payments, handovers] = await Promise.all([
      prisma.cashTransaction.findMany({
        where: { occurredAt: { gte: startAt, lte: endAt } },
        orderBy: { occurredAt: "desc" },
        take: 100,
      }),
      prisma.payment.findMany({
        where: {
          paidAt: { gte: startAt, lte: endAt },
          booking: {
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
        },
        include: {
          booking: {
            select: {
              bookingCode: true,
              room: { select: { roomNumber: true } },
              guest: { select: { fullName: true } },
            },
          },
        },
        orderBy: { paidAt: "desc" },
        take: 100,
      }),
      prisma.shiftHandover.findMany({
        orderBy: { closedAt: "desc" },
        take: 15,
      }),
    ]);

    const bookingIncomeByMethod: Record<PaymentMethod, number> = {
      CASH: 0,
      BANK_TRANSFER: 0,
      CARD: 0,
      OTA_COLLECT: 0,
    };
    let bookingIncomeTotal = 0;
    for (const p of payments) {
      bookingIncomeByMethod[p.method] += p.amount;
      bookingIncomeTotal += p.amount;
    }

    let otherIncomeTotal = 0;
    let expenseTotal = 0;
    let expenseCashTotal = 0;
    let otherIncomeCashTotal = 0;

    for (const t of transactions) {
      if (t.direction === CashDirection.INCOME) {
        otherIncomeTotal += t.amount;
        if (t.method === PaymentMethod.CASH) otherIncomeCashTotal += t.amount;
      } else {
        expenseTotal += t.amount;
        if (t.method === PaymentMethod.CASH) expenseCashTotal += t.amount;
      }
    }

    const totalIncome = bookingIncomeTotal + otherIncomeTotal;
    const netCashFlow = totalIncome - expenseTotal;
    const expectedCashInDrawer =
      bookingIncomeByMethod.CASH + otherIncomeCashTotal - expenseCashTotal;

    return NextResponse.json({
      range,
      startDate: startStr,
      todayStr,
      summary: {
        bookingIncomeTotal,
        otherIncomeTotal,
        totalIncome,
        expenseTotal,
        netCashFlow,
        expenseCashTotal,
        expectedCashInDrawer,
        bookingIncomeByMethod,
      },
      transactions,
      payments,
      handovers,
    });
  } catch (error) {
    console.error("Lỗi tải sổ Thu – Chi:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu sổ Thu – Chi." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createCashTransactionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const currentUser = await getCurrentUserRole();
    const occurredAt = parsed.data.occurredAt
      ? new Date(parsed.data.occurredAt)
      : new Date();

    const created = await prisma.cashTransaction.create({
      data: {
        direction: parsed.data.direction,
        category: parsed.data.category,
        amount: parsed.data.amount,
        method: parsed.data.method,
        note: parsed.data.note || null,
        occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
        createdBy: currentUser?.email ?? null,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Lỗi tạo phiếu Thu – Chi:", error);
    return NextResponse.json(
      { error: "Không thể lưu phiếu Thu – Chi." },
      { status: 500 }
    );
  }
}
