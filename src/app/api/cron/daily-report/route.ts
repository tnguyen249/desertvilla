import { NextRequest, NextResponse } from "next/server";
import {
  ApprovalRequestType,
  ApprovalStatus,
  BookingStatus,
  CashDirection,
  ChargeStatus,
  HousekeepingStatus,
  PaymentMethod,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getDaily17hCutoffWindow } from "@/lib/business-day";
import { getCurrentUserRole, isManagerOrAdmin } from "@/lib/auth";

function isAuthorizedCronOrAdmin(
  request: NextRequest,
  userRole: string | null
): boolean {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader === `Bearer ${secret}`) return true;
    const { searchParams } = new URL(request.url);
    if (searchParams.get("secret") === secret) return true;
  }
  return Boolean(userRole && isManagerOrAdmin(userRole));
}

const ANOMALY_ACTIONS = [
  "BOOKING_DELETE",
  "BOOKING_CREATE_BACKDATED",
  "PAYMENT_UPDATE",
  "PAYMENT_DELETE",
  "PAYMENT_REFUND_ADD",
  "PAYMENT_DEBT_ADD",
  "CHARGE_DELETE",
  "CHARGE_VOID",
  "CASH_CREATE_BACKDATED",
  "CASH_DELETE",
  "APPROVAL_REQUEST_CREATE",
  "ROOM_TYPE_UPDATE",
  "ROOM_SET_MAINTENANCE",
  "ROOM_SET_OOO",
  "SHIFT_HANDOVER_VARIANCE",
];

/**
 * API tổng hợp báo cáo chốt ca cuối ngày (chu kỳ 17:00 → 17:00 giờ Việt Nam).
 * Sẵn sàng gọi tự động qua cron-job.org bằng Header `Authorization: Bearer <CRON_SECRET>`
 * hoặc query `?secret=<CRON_SECRET>`.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUserRole();
  if (!isAuthorizedCronOrAdmin(request, user?.role ?? null)) {
    return NextResponse.json(
      { error: "Không có quyền truy cập báo cáo chốt ca tự động." },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const cutoff = getDaily17hCutoffWindow(searchParams.get("date"));
    const rangeFilter = { gte: cutoff.windowStart, lt: cutoff.windowEnd };

    const [
      inHouseCount,
      checkInCount,
      checkOutCount,
      payments,
      charges,
      voidedCharges,
      cashTransactions,
      backdatedBookings,
      abnormalRooms,
      cashVariances,
      pendingApprovals,
      discountAndWaiverApprovals,
      anomalyLogs,
    ] = await Promise.all([
      prisma.booking.count({ where: { status: BookingStatus.CHECKED_IN } }),
      prisma.booking.count({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          checkIn: rangeFilter,
        },
      }),
      prisma.booking.count({
        where: {
          status: BookingStatus.CHECKED_OUT,
          checkOut: rangeFilter,
        },
      }),
      prisma.payment.findMany({
        where: {
          paidAt: rangeFilter,
          booking: {
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
        },
        select: { amount: true, method: true, type: true },
      }),
      prisma.extraCharge.findMany({
        where: {
          createdAt: rangeFilter,
          status: { not: ChargeStatus.VOIDED },
        },
        select: { totalPrice: true, status: true },
      }),
      prisma.extraCharge.findMany({
        where: {
          createdAt: rangeFilter,
          status: ChargeStatus.VOIDED,
        },
        select: {
          id: true,
          itemName: true,
          quantity: true,
          totalPrice: true,
          voidReason: true,
          booking: { select: { bookingCode: true, room: { select: { roomNumber: true } } } },
        },
      }),
      prisma.cashTransaction.findMany({
        where: { occurredAt: rangeFilter },
        select: {
          id: true,
          direction: true,
          category: true,
          amount: true,
          method: true,
          isBackdated: true,
          receiptImageUrl: true,
          createdBy: true,
          occurredAt: true,
        },
      }),
      prisma.booking.findMany({
        where: {
          createdAt: rangeFilter,
          isBackdated: true,
        },
        select: {
          id: true,
          bookingCode: true,
          checkIn: true,
          totalAmount: true,
          room: { select: { roomNumber: true } },
          guest: { select: { fullName: true } },
        },
      }),
      prisma.room.findMany({
        where: {
          housekeepingStatus: {
            in: [HousekeepingStatus.MAINTENANCE, HousekeepingStatus.OOO],
          },
        },
        select: {
          id: true,
          roomNumber: true,
          zone: true,
          housekeepingStatus: true,
          maintenanceNote: true,
          updatedAt: true,
        },
      }),
      prisma.shiftHandover.findMany({
        where: {
          closedAt: rangeFilter,
          variance: { not: 0 },
        },
        select: {
          id: true,
          shiftName: true,
          staffName: true,
          expectedCash: true,
          closingCash: true,
          variance: true,
          closedAt: true,
        },
      }),
      prisma.approvalRequest.findMany({
        where: { status: ApprovalStatus.PENDING_APPROVAL },
        select: {
          id: true,
          requestType: true,
          entityType: true,
          entityId: true,
          requestedByEmail: true,
          reason: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.approvalRequest.findMany({
        where: {
          createdAt: rangeFilter,
          requestType: {
            in: [
              ApprovalRequestType.DISCOUNT,
              ApprovalRequestType.LATE_CHECKOUT_WAIVER,
              ApprovalRequestType.FREE_ROOM_CHANGE,
            ],
          },
        },
        select: {
          id: true,
          requestType: true,
          status: true,
          requestedByEmail: true,
          reason: true,
          createdAt: true,
        },
      }),
      prisma.auditLog.findMany({
        where: {
          createdAt: rangeFilter,
          action: { in: ANOMALY_ACTIONS },
        },
        select: {
          id: true,
          severity: true,
          actorEmail: true,
          action: true,
          entityType: true,
          entityId: true,
          summary: true,
          ipAddress: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const roomRevenueByMethod: Record<PaymentMethod, number> = {
      CASH: 0,
      BANK_TRANSFER: 0,
      CARD: 0,
      OTA_COLLECT: 0,
    };
    let roomRevenueTotal = 0;
    for (const p of payments) {
      roomRevenueByMethod[p.method] += p.amount;
      roomRevenueTotal += p.amount;
    }

    const fnbRevenueTotal = charges.reduce((sum, c) => sum + c.totalPrice, 0);
    const pendingFnbCount = charges.filter(
      (c) => c.status === ChargeStatus.PENDING
    ).length;

    let otherIncomeCash = 0;
    let otherIncomeTransfer = 0;
    let expenseCash = 0;
    let expenseTransfer = 0;
    let expenseTotal = 0;
    const backdatedCashTransactions = cashTransactions.filter(
      (t) => t.isBackdated
    );
    const missingReceiptExpenseIds: string[] = [];

    for (const t of cashTransactions) {
      if (t.direction === CashDirection.INCOME) {
        if (t.method === PaymentMethod.CASH) otherIncomeCash += t.amount;
        if (t.method === PaymentMethod.BANK_TRANSFER)
          otherIncomeTransfer += t.amount;
      } else {
        expenseTotal += t.amount;
        if (t.method === PaymentMethod.CASH) expenseCash += t.amount;
        if (t.method === PaymentMethod.BANK_TRANSFER)
          expenseTransfer += t.amount;
        if (!t.receiptImageUrl) missingReceiptExpenseIds.push(t.id);
      }
    }

    const cashInDrawer =
      roomRevenueByMethod.CASH + otherIncomeCash - expenseCash;
    const bankTransferToOwner =
      roomRevenueByMethod.BANK_TRANSFER + otherIncomeTransfer - expenseTransfer;

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      period: {
        reportDate: cutoff.reportDateStr,
        windowStart: cutoff.windowStart.toISOString(),
        windowEnd: cutoff.windowEnd.toISOString(),
        windowLabel: `${cutoff.windowStartLabel} → ${cutoff.windowEndLabel}`,
      },
      rooms: {
        inHouse: inHouseCount,
        checkIns: checkInCount,
        checkOuts: checkOutCount,
      },
      revenue: {
        roomRevenueTotal,
        fnbAndExtraChargeTotal: fnbRevenueTotal,
        pendingFnbOrdersCount: pendingFnbCount,
        byMethod: {
          cash: roomRevenueByMethod.CASH + otherIncomeCash,
          bankTransfer:
            roomRevenueByMethod.BANK_TRANSFER + otherIncomeTransfer,
          card: roomRevenueByMethod.CARD,
          otaCollect: roomRevenueByMethod.OTA_COLLECT,
        },
        expenses: {
          total: expenseTotal,
          cash: expenseCash,
          bankTransfer: expenseTransfer,
        },
        separation: {
          cashInDrawer,
          bankTransferToOwner,
        },
      },
      anomalies: {
        totalAnomalyLogs: anomalyLogs.length,
        pendingApprovalsCount: pendingApprovals.length,
        missingReceiptExpensesCount: missingReceiptExpenseIds.length,
        // 5 nhóm cảnh báo tách bạch cho chủ khách sạn
        abnormalRooms,
        discountAndWaiverApprovals,
        voidedCharges,
        cashVariances,
        backdatedEntries: {
          bookings: backdatedBookings,
          cashTransactions: backdatedCashTransactions.map((t) => ({
            id: t.id,
            direction: t.direction,
            category: t.category,
            amount: t.amount,
            createdBy: t.createdBy,
            occurredAt: t.occurredAt,
          })),
        },
        pendingApprovals,
        logs: anomalyLogs,
      },
    });
  } catch (error) {
    console.error("Lỗi tạo báo cáo chốt ca tự động:", error);
    return NextResponse.json(
      { error: "Không thể tổng hợp báo cáo chốt ca tự động." },
      { status: 500 }
    );
  }
}
