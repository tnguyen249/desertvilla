import { NextRequest, NextResponse } from "next/server";
import { BookingStatus, CashDirection, PaymentMethod } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE } from "@/lib/format";
import {
  addDaysToDateString,
  getTodayVnDateString,
} from "@/services/booking.service";
import { createCashTransactionSchema } from "@/lib/validations";
import { getCurrentUserRole, isManagerOrAdmin } from "@/lib/auth";
import { getDaily17hCutoffWindow } from "@/lib/business-day";
import { writeAuditLog } from "@/lib/audit";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawRange = searchParams.get("range");
    const range: "daily17" | "today" | "month" =
      rawRange === "month"
        ? "month"
        : rawRange === "today"
          ? "today"
          : "daily17";

    const todayStr = getTodayVnDateString();
    const cutoff = getDaily17hCutoffWindow(searchParams.get("date"));

    let startAt: Date;
    let endAt: Date;
    let startStr: string;
    let windowLabel: string;
    const isHalfOpen = range === "daily17";

    if (range === "daily17") {
      startAt = cutoff.windowStart;
      endAt = cutoff.windowEnd;
      startStr = cutoff.reportDateStr;
      windowLabel = `${cutoff.windowStartLabel} → ${cutoff.windowEndLabel}`;
    } else {
      startStr =
        range === "month" ? addDaysToDateString(todayStr, -29) : todayStr;
      startAt = fromZonedTime(`${startStr}T00:00:00`, APP_TIMEZONE);
      endAt = fromZonedTime(`${todayStr}T23:59:59.999`, APP_TIMEZONE);
      windowLabel = `${formatInTimeZone(startAt, APP_TIMEZONE, "dd/MM/yyyy HH:mm")} → ${formatInTimeZone(endAt, APP_TIMEZONE, "dd/MM/yyyy HH:mm")}`;
    }

    const occurredFilter = isHalfOpen
      ? { gte: startAt, lt: endAt }
      : { gte: startAt, lte: endAt };

    // Không giới hạn take trước khi tính tổng để tránh cắt hụt doanh thu tháng / chu kỳ đông khách
    const [allTransactions, allPayments, handovers] = await Promise.all([
      prisma.cashTransaction.findMany({
        where: { occurredAt: occurredFilter },
        orderBy: { occurredAt: "desc" },
      }),
      prisma.payment.findMany({
        where: {
          paidAt: occurredFilter,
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
    for (const p of allPayments) {
      bookingIncomeByMethod[p.method] += p.amount;
      bookingIncomeTotal += p.amount;
    }

    let otherIncomeTotal = 0;
    let expenseTotal = 0;
    let expenseCashTotal = 0;
    let otherIncomeCashTotal = 0;

    for (const t of allTransactions) {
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

    const currentUser = await getCurrentUserRole();
    const isBlindClose = Boolean(
      currentUser && !isManagerOrAdmin(currentUser.role)
    );

    return NextResponse.json({
      range,
      startDate: startStr,
      todayStr,
      windowLabel,
      isBlindClose,
      summary: {
        bookingIncomeTotal,
        otherIncomeTotal,
        totalIncome,
        expenseTotal,
        netCashFlow,
        expenseCashTotal,
        // Mục 4: Chốt ca mù — ẩn số tiền lý thuyết tại két trước khi nhân viên chốt ca
        expectedCashInDrawer: isBlindClose ? null : expectedCashInDrawer,
        bookingIncomeByMethod,
      },
      transactions: allTransactions.slice(0, 200),
      payments: allPayments.slice(0, 200),
      totalTransactionsCount: allTransactions.length,
      totalPaymentsCount: allPayments.length,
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
    const now = new Date();
    const parsedOccurredAt = parsed.data.occurredAt
      ? new Date(parsed.data.occurredAt)
      : now;
    const occurredAt = Number.isNaN(parsedOccurredAt.getTime())
      ? now
      : parsedOccurredAt;

    // Khóa thời gian thực: gắn cờ cảnh báo nếu nhập liệu lùi quá 2 giờ so với thời điểm hiện tại
    const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
    const isBackdated = now.getTime() - occurredAt.getTime() > TWO_HOURS_MS;

    const created = await prisma.cashTransaction.create({
      data: {
        direction: parsed.data.direction,
        category: parsed.data.category,
        amount: parsed.data.amount,
        method: parsed.data.method,
        note: parsed.data.note || null,
        receiptImageUrl: parsed.data.receiptImageUrl || null,
        isBackdated,
        occurredAt,
        createdBy: currentUser?.email ?? null,
      },
    });

    await writeAuditLog({
      request,
      action: isBackdated ? "CASH_CREATE_BACKDATED" : "CASH_CREATE",
      entityType: "CASH_TRANSACTION",
      entityId: created.id,
      summary: `${isBackdated ? "[LÙI NGÀY] " : ""}${created.direction === "INCOME" ? "Phiếu thu" : "Phiếu chi"} "${created.category}" ${created.amount.toLocaleString("vi-VN")} ₫ (${created.method})`,
      newValue: {
        direction: created.direction,
        category: created.category,
        amount: created.amount,
        method: created.method,
        hasReceipt: Boolean(created.receiptImageUrl),
        isBackdated,
        occurredAt: created.occurredAt.toISOString(),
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
