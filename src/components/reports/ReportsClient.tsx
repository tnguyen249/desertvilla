"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Home,
  Printer,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { BookingSource, BookingStatus, PaymentMethod } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";
import { BOOKING_SOURCE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { APP_TIMEZONE, formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";
import { RevenueDashboard } from "@/components/reports/RevenueDashboard";

interface OccupancyPoint {
  dateStr: string;
  label: string;
  fullDate: string;
  occupied: number;
  available: number;
  occupancyRate: number;
}

interface SourceRevenue {
  source: BookingSource;
  revenue: number;
  count: number;
  nights?: number;
  share: number;
}

interface ForecastDay {
  dateStr: string;
  fullDate: string;
  bookedRooms: number;
  availableRooms: number;
  occupancyRate: number;
  isToday: boolean;
}

interface DailyRevenuePoint {
  dateStr: string;
  label: string;
  fullDate: string;
  occupied: number;
  occupancyRate: number;
  collectedAmount: number;
  cashAmount: number;
  bankTransferAmount: number;
  cardAmount: number;
  otaCollectAmount: number;
  paymentCount: number;
}

interface DailyPaymentEntry {
  id: string;
  paidAt: string;
  amount: number;
  method: PaymentMethod;
  note: string | null;
  bookingId: string;
  bookingCode: string;
  roomNumber: string;
  roomTypeName: string;
  guestName: string;
  source: BookingSource;
  status: BookingStatus;
  totalAmount: number;
  paidAmount: number;
}

interface UnpaidInHouseItem {
  id: string;
  bookingCode: string;
  roomNumber: string;
  guestName: string;
  guestPhone: string | null;
  checkIn: string;
  checkOut: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  source: BookingSource;
}

interface PendingArrivalItem {
  id: string;
  bookingCode: string;
  roomNumber: string;
  guestName: string;
  guestPhone: string | null;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  source: BookingSource;
}

interface DailyCutoffDTO {
  reportDateStr: string;
  windowStartIso: string;
  windowEndIso: string;
  windowStartLabel: string;
  windowEndLabel: string;
  cutoffHour: number;
  otherIncomeTotal: number;
  expenseTotal: number;
  netCashTotal: number;
  checkedInRoomsCount: number;
  pendingRoomsCount: number;
  paymentEntries: DailyPaymentEntry[];
  unpaidInHouse: UnpaidInHouseItem[];
  pendingArrivals: PendingArrivalItem[];
}

interface ReportsDTO {
  range: "daily17" | "day" | "week" | "month";
  totalRoomsCount: number;
  sellableRoomsCount: number;
  averageOccupancy: number;
  totalRevenue: number;
  roomRevenue?: number;
  extraChargeRevenue?: number;
  totalCollected: number;
  totalPaymentCount?: number;
  collectedByMethod?: Record<PaymentMethod, number>;
  directGroupRevenue: number;
  otaGroupRevenue: number;
  occupancySeries: OccupancyPoint[];
  dailyRevenueSeries?: DailyRevenuePoint[];
  revenueBySource: SourceRevenue[];
  forecast7Days: ForecastDay[];
  dailyCutoff?: DailyCutoffDTO;
}

const SOURCE_BAR_COLORS: Record<BookingSource, string> = {
  DIRECT: "bg-emerald-600",
  WALK_IN: "bg-emerald-500",
  FACEBOOK: "bg-teal-500",
  BOOKING_COM: "bg-blue-600",
  AGODA: "bg-sky-500",
};

function getTodayVnStr(): string {
  return formatInTimeZone(new Date(), APP_TIMEZONE, "yyyy-MM-dd");
}

function getCurrentVnHour(): number {
  return Number(formatInTimeZone(new Date(), APP_TIMEZONE, "HH"));
}

function shiftDateStr(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

export function ReportsClient() {
  const [activeTab, setActiveTab] = useState<"daily17" | "revenue" | "occupancy">(
    "daily17"
  );
  const [range, setRange] = useState<"day" | "week" | "month">("week");
  const [reportDate, setReportDate] = useState<string>(getTodayVnStr);
  const [data, setData] = useState<ReportsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (activeTab === "revenue") return;
    setLoading(true);
    setError(null);
    try {
      const effectiveRange = activeTab === "daily17" ? "daily17" : range;
      const qs = new URLSearchParams({ range: effectiveRange });
      if (effectiveRange === "daily17") {
        qs.set("date", reportDate);
      }
      const res = await fetch(`/api/reports?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể tải dữ liệu báo cáo.");
        return;
      }
      setData(json as ReportsDTO);
    } catch {
      setError(
        "Không thể kết nối cơ sở dữ liệu. Vui lòng kiểm tra file .env (Supabase)."
      );
    } finally {
      setLoading(false);
    }
  }, [activeTab, range, reportDate]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const directShare =
    data && data.totalRevenue > 0
      ? Math.round((data.directGroupRevenue / data.totalRevenue) * 100)
      : 0;
  const otaShare =
    data && data.totalRevenue > 0 ? Math.max(0, 100 - directShare) : 0;

  const todayStr = getTodayVnStr();
  const isAfter17h = getCurrentVnHour() >= 17;
  const daily = data?.dailyCutoff;

  return (
    <AppShell>
      <div className="pb-6">
        <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="rounded-md border p-2 text-muted-foreground hover:bg-muted"
                aria-label="Về trang chủ"
              >
                <Home className="h-4 w-4" />
              </Link>
              <div>
                <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
                  <BarChart3 className="h-5 w-5 text-primary" />
                  Báo cáo doanh thu &amp; công suất
                </h1>
                <p className="text-xs text-muted-foreground">
                  Chốt doanh thu 17:00 hàng ngày • Theo dõi hiệu suất DesertVilla (Asia/Ho_Chi_Minh)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeTab === "occupancy" && (
                <div className="flex rounded-md border bg-secondary/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => setRange("day")}
                    className={cn(
                      "rounded px-3 py-1.5 text-sm font-medium",
                      range === "day"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Theo ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => setRange("week")}
                    className={cn(
                      "rounded px-3 py-1.5 text-sm font-medium",
                      range === "week"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    7 ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => setRange("month")}
                    className={cn(
                      "rounded px-3 py-1.5 text-sm font-medium",
                      range === "month"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    30 ngày
                  </button>
                </div>
              )}

              {activeTab !== "revenue" && (
                <button
                  type="button"
                  onClick={loadReports}
                  disabled={loading}
                  className="rounded-md border p-2 hover:bg-muted disabled:opacity-60"
                  aria-label="Làm mới báo cáo"
                >
                  <RefreshCw
                    className={cn("h-4 w-4", loading && "animate-spin")}
                  />
                </button>
              )}

              <Link
                href="/calendar"
                className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
              >
                <CalendarDays className="h-4 w-4" />
                <span className="hidden sm:inline">Lịch phòng</span>
              </Link>
              <UserSessionBar compact />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl space-y-5 px-4 py-4">
          {/* Thanh chuyển chế độ xem báo cáo */}
          <div
            className="flex flex-wrap border-b print:hidden"
            role="tablist"
            aria-label="Chế độ xem báo cáo"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "daily17"}
              onClick={() => setActiveTab("daily17")}
              className={cn(
                "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                activeTab === "daily17"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Clock className="h-4 w-4" />
              Chốt 17:00 hàng ngày
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "revenue"}
              onClick={() => setActiveTab("revenue")}
              className={cn(
                "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                activeTab === "revenue"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Wallet className="h-4 w-4" />
              Phân tích doanh thu phòng
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "occupancy"}
              onClick={() => setActiveTab("occupancy")}
              className={cn(
                "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                activeTab === "occupancy"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <TrendingUp className="h-4 w-4" />
              Công suất &amp; Dự báo
            </button>
          </div>

          {activeTab === "revenue" ? (
            <RevenueDashboard />
          ) : (
            <>
              {/* Thanh chọn ngày chốt 17:00 */}
              {activeTab === "daily17" && (
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5 shadow-sm print:border-0 print:shadow-none">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                      <Clock className="h-4 w-4 text-primary" />
                      <span>
                        Chu kỳ chốt 17:00:{" "}
                        {daily
                          ? `${daily.windowStartLabel} → ${daily.windowEndLabel}`
                          : "Đang tải..."}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Bao gồm mọi giao dịch thu tiền phòng từ 17:00 ngày hôm
                      trước đến trước 17:00 ngày báo cáo (không lọt giao dịch
                      buổi tối).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    <div className="flex items-center rounded-md border bg-background">
                      <button
                        type="button"
                        onClick={() =>
                          setReportDate((prev) => shiftDateStr(prev, -1))
                        }
                        className="p-2 hover:bg-muted"
                        aria-label="Ngày trước"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <input
                        type="date"
                        value={reportDate}
                        onChange={(e) => {
                          if (e.target.value) setReportDate(e.target.value);
                        }}
                        className="bg-transparent px-2 py-1.5 text-sm font-medium focus:outline-none"
                        aria-label="Chọn ngày chốt báo cáo 17:00"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setReportDate((prev) => shiftDateStr(prev, 1))
                        }
                        className="p-2 hover:bg-muted"
                        aria-label="Ngày tiếp theo"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>

                    {reportDate !== todayStr && (
                      <button
                        type="button"
                        onClick={() => setReportDate(todayStr)}
                        className="rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                      >
                        Hôm nay
                      </button>
                    )}

                    {isAfter17h && reportDate === todayStr && (
                      <button
                        type="button"
                        onClick={() => setReportDate(shiftDateStr(todayStr, 1))}
                        className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                        title="Xem các giao dịch phát sinh sau 17:00 hôm nay (thuộc kỳ chốt 17:00 ngày mai)"
                      >
                        Sau 17:00 hôm nay →
                      </button>
                    )}

                    <a
                      href={`/api/exports/daily-report?date=${encodeURIComponent(reportDate)}`}
                      className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Xuất CSV
                    </a>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      In báo cáo
                    </button>
                  </div>
                </section>
              )}

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {error}
                </div>
              )}

              {loading && !data ? (
                <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
                  Đang tổng hợp dữ liệu báo cáo...
                </div>
              ) : data ? (
                <>
                  {/* KPI cards */}
                  <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border bg-card p-4 shadow-sm">
                      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                        <span>
                          {activeTab === "daily17"
                            ? "Thực thu tiền phòng (Chốt 17:00)"
                            : "Thực thu trong kỳ (theo ngày thu)"}
                        </span>
                        <Wallet className="h-4 w-4 text-emerald-600" />
                      </div>
                      <div className="mt-2 text-2xl font-bold text-emerald-700">
                        {formatCurrency(data.totalCollected)}
                      </div>
                      {data.collectedByMethod ? (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          TM: {formatCurrency(data.collectedByMethod.CASH)} • CK:{" "}
                          {formatCurrency(data.collectedByMethod.BANK_TRANSFER)}
                        </p>
                      ) : null}
                    </div>

                    <div className="rounded-xl border bg-card p-4 shadow-sm">
                      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                        <span>
                          {activeTab === "daily17"
                            ? "Công suất đêm báo cáo"
                            : "Công suất phòng trung bình"}
                        </span>
                        <TrendingUp className="h-4 w-4 text-primary" />
                      </div>
                      <div className="mt-2 text-3xl font-bold text-foreground">
                        {data.averageOccupancy}%
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {daily
                          ? `Đã nhận: ${daily.checkedInRoomsCount} phòng • Chưa đến: ${daily.pendingRoomsCount} phòng`
                          : `Tính trên ${data.sellableRoomsCount}/${data.totalRoomsCount} phòng đang kinh doanh`}
                      </p>
                    </div>

                    <div className="rounded-xl border bg-card p-4 shadow-sm">
                      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                        <span>
                          {activeTab === "daily17"
                            ? "Dòng tiền ròng chu kỳ 17:00"
                            : "Doanh thu theo đêm trong kỳ"}
                        </span>
                        <Wallet className="h-4 w-4 text-primary" />
                      </div>
                      <div className="mt-2 text-2xl font-bold text-primary">
                        {formatCurrency(
                          daily ? daily.netCashTotal : data.totalRevenue
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {daily
                          ? `Thu khác: ${formatCurrency(daily.otherIncomeTotal)} • Chi: ${formatCurrency(daily.expenseTotal)}`
                          : `Phòng: ${formatCurrency(data.roomRevenue ?? data.totalRevenue)} • Phụ thu: ${formatCurrency(data.extraChargeRevenue ?? 0)}`}
                      </p>
                    </div>

                    <div className="rounded-xl border bg-card p-4 shadow-sm">
                      <div className="text-xs font-medium text-muted-foreground">
                        Trực tiếp vs Booking.com / OTA
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2 text-sm font-semibold">
                        <span className="text-emerald-700">
                          Trực tiếp: {directShare}%
                        </span>
                        <span className="text-blue-700">OTA: {otaShare}%</span>
                      </div>
                      <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className="bg-emerald-600 transition-all"
                          style={{ width: `${directShare}%` }}
                        />
                        <div
                          className="bg-blue-600 transition-all"
                          style={{ width: `${otaShare}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
                        <span>{formatCurrency(data.directGroupRevenue)}</span>
                        <span>{formatCurrency(data.otaGroupRevenue)}</span>
                      </div>
                    </div>
                  </section>

                  {data.collectedByMethod && (
                    <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map(
                        (method) => (
                          <div
                            key={method}
                            className="rounded-lg border bg-card px-3 py-2.5 text-xs"
                          >
                            <div className="text-muted-foreground">
                              Thực thu — {PAYMENT_METHOD_LABELS[method]}
                            </div>
                            <div className="mt-0.5 text-sm font-bold text-foreground">
                              {formatCurrency(
                                data.collectedByMethod?.[method] ?? 0
                              )}
                            </div>
                          </div>
                        )
                      )}
                    </section>
                  )}

                  {/* Chi tiết Báo cáo chốt 17:00 */}
                  {activeTab === "daily17" && daily && (
                    <>
                      {(daily.unpaidInHouse.length > 0 ||
                        daily.pendingArrivals.length > 0) && (
                        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          {daily.unpaidInHouse.length > 0 && (
                            <div className="overflow-hidden rounded-xl border border-rose-200 bg-card shadow-sm">
                              <div className="flex items-center justify-between border-b border-rose-200 bg-rose-50 px-4 py-3">
                                <h2 className="flex items-center gap-2 text-sm font-bold text-rose-800">
                                  <AlertTriangle className="h-4 w-4" />
                                  Phòng đang ở nhưng chưa thu đủ tiền (
                                  {daily.unpaidInHouse.length})
                                </h2>
                                <Link
                                  href="/front-desk"
                                  className="text-xs font-medium text-rose-700 hover:underline print:hidden"
                                >
                                  Xử lý tại Lễ tân →
                                </Link>
                              </div>
                              <div className="divide-y">
                                {daily.unpaidInHouse.map((item) => (
                                  <div
                                    key={item.id}
                                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                                  >
                                    <div>
                                      <span className="font-bold text-foreground">
                                        Phòng {item.roomNumber}
                                      </span>{" "}
                                      • {item.guestName} ({item.bookingCode})
                                      <div className="text-[11px] text-muted-foreground">
                                        {formatDate(item.checkIn)} →{" "}
                                        {formatDate(item.checkOut)} • Tổng{" "}
                                        {formatCurrency(item.totalAmount)} • Đã
                                        thu {formatCurrency(item.paidAmount)}
                                      </div>
                                    </div>
                                    <div className="font-bold text-rose-600">
                                      Còn nợ{" "}
                                      {formatCurrency(item.remainingAmount)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {daily.pendingArrivals.length > 0 && (
                            <div className="overflow-hidden rounded-xl border border-amber-200 bg-card shadow-sm">
                              <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-4 py-3">
                                <h2 className="flex items-center gap-2 text-sm font-bold text-amber-800">
                                  <Clock className="h-4 w-4" />
                                  Khách đặt hôm nay chưa nhận phòng (
                                  {daily.pendingArrivals.length})
                                </h2>
                                <Link
                                  href="/front-desk"
                                  className="text-xs font-medium text-amber-800 hover:underline print:hidden"
                                >
                                  Xem Lễ tân →
                                </Link>
                              </div>
                              <div className="divide-y">
                                {daily.pendingArrivals.map((item) => (
                                  <div
                                    key={item.id}
                                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                                  >
                                    <div>
                                      <span className="font-bold text-foreground">
                                        Phòng {item.roomNumber}
                                      </span>{" "}
                                      • {item.guestName} (
                                      {BOOKING_SOURCE_LABELS[item.source]})
                                      {item.guestPhone && (
                                        <span className="text-muted-foreground">
                                          {" "}
                                          • {item.guestPhone}
                                        </span>
                                      )}
                                    </div>
                                    <div className="font-semibold text-amber-800">
                                      Còn thu{" "}
                                      {formatCurrency(item.remainingAmount)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </section>
                      )}

                      <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5">
                          <div>
                            <h2 className="text-base font-semibold">
                              Bảng kê thu tiền phòng chốt 17:00 (
                              {daily.paymentEntries.length} giao dịch)
                            </h2>
                            <p className="text-xs text-muted-foreground">
                              Khung giờ: {daily.windowStartLabel} →{" "}
                              {daily.windowEndLabel}
                            </p>
                          </div>
                          <div className="text-sm font-bold text-emerald-700">
                            Tổng: {formatCurrency(data.totalCollected)}
                          </div>
                        </div>

                        {daily.paymentEntries.length === 0 ? (
                          <div className="p-8 text-center text-sm text-muted-foreground">
                            Chưa có giao dịch thu tiền phòng nào trong chu kỳ{" "}
                            {daily.windowStartLabel} → {daily.windowEndLabel}.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-xs sm:text-sm">
                              <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                                <tr>
                                  <th className="px-4 py-2.5">Thời gian thu</th>
                                  <th className="px-3 py-2.5">
                                    Phòng / Mã đơn
                                  </th>
                                  <th className="px-3 py-2.5">
                                    Khách lưu trú
                                  </th>
                                  <th className="px-3 py-2.5">Nguồn</th>
                                  <th className="px-3 py-2.5">Phương thức</th>
                                  <th className="px-4 py-2.5 text-right">
                                    Số tiền thu
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y">
                                {daily.paymentEntries.map((entry) => (
                                  <tr key={entry.id}>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                                      {formatDateTime(entry.paidAt)}
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span className="font-bold text-foreground">
                                        Phòng {entry.roomNumber}
                                      </span>
                                      <div className="text-[11px] text-muted-foreground">
                                        {entry.bookingCode} •{" "}
                                        {entry.roomTypeName}
                                      </div>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <div className="font-medium">
                                        {entry.guestName}
                                      </div>
                                      {entry.note && (
                                        <div className="text-[11px] text-muted-foreground">
                                          {entry.note}
                                        </div>
                                      )}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                                      {BOOKING_SOURCE_LABELS[entry.source]}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                                      {PAYMENT_METHOD_LABELS[entry.method]}
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-bold text-emerald-700">
                                      {formatCurrency(entry.amount)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </section>
                    </>
                  )}

                  {/* Biểu đồ công suất phòng (%) */}
                  <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
                    <div className="mb-4 flex items-center justify-between">
                      <h2 className="text-base font-semibold">
                        Biểu đồ công suất phòng (
                        {activeTab === "occupancy" && range === "month"
                          ? "30 ngày"
                          : activeTab === "occupancy" && range === "day"
                            ? "Hôm nay"
                            : "7 ngày gần nhất"}
                        )
                      </h2>
                      <span className="text-xs text-muted-foreground">
                        Đơn vị: %
                      </span>
                    </div>

                    <div className="overflow-x-auto pb-2">
                      <div
                        className={cn(
                          "flex h-56 items-end gap-1.5 pt-6",
                          activeTab === "occupancy" && range === "month"
                            ? "min-w-[780px]"
                            : "min-w-full"
                        )}
                      >
                        {data.occupancySeries.map((pt) => (
                          <div
                            key={pt.dateStr}
                            className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                            title={`${pt.fullDate}: ${pt.occupancyRate}% (${pt.occupied} phòng đang đặt, ${pt.available} phòng trống)`}
                          >
                            <span className="text-[10px] font-semibold text-foreground">
                              {pt.occupancyRate > 0
                                ? `${pt.occupancyRate}%`
                                : ""}
                            </span>
                            <div className="flex w-full max-w-10 flex-1 items-end rounded-t bg-secondary/60">
                              <div
                                className="w-full rounded-t bg-primary transition-all"
                                style={{
                                  height: `${Math.max(
                                    pt.occupancyRate,
                                    pt.occupancyRate > 0 ? 4 : 0
                                  )}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] text-muted-foreground">
                              {pt.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    {/* Doanh thu theo nguồn */}
                    <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
                      <h2 className="mb-4 text-base font-semibold">
                        {activeTab === "daily17"
                          ? "Thực thu theo nguồn đặt phòng (Chốt 17:00)"
                          : "Doanh thu theo nguồn đặt phòng"}
                      </h2>
                      <div className="space-y-3">
                        {data.revenueBySource.map((item) => (
                          <div key={item.source} className="space-y-1">
                            <div className="flex items-center justify-between text-sm">
                              <span className="font-medium">
                                {BOOKING_SOURCE_LABELS[item.source]}{" "}
                                <span className="text-xs text-muted-foreground">
                                  ({item.count} đơn)
                                </span>
                              </span>
                              <span className="font-semibold">
                                {formatCurrency(item.revenue)}{" "}
                                <span className="text-xs font-normal text-muted-foreground">
                                  ({item.share}%)
                                </span>
                              </span>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all",
                                  SOURCE_BAR_COLORS[item.source]
                                )}
                                style={{ width: `${item.share}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Dự báo số phòng trống 7 ngày tới */}
                    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
                      <div className="border-b px-4 py-3.5 sm:px-5">
                        <h2 className="text-base font-semibold">
                          Dự báo số phòng trống 7 ngày tới
                        </h2>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                            <tr>
                              <th className="px-4 py-2.5">Ngày</th>
                              <th className="px-3 py-2.5 text-center">
                                Đã đặt
                              </th>
                              <th className="px-3 py-2.5 text-center">
                                Còn trống
                              </th>
                              <th className="px-4 py-2.5 text-right">
                                Công suất
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {data.forecast7Days.map((day) => (
                              <tr
                                key={day.dateStr}
                                className={cn(
                                  day.isToday && "bg-primary/5 font-semibold"
                                )}
                              >
                                <td className="px-4 py-2.5">
                                  {day.fullDate}
                                  {day.isToday && (
                                    <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                                      Hôm nay
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-center">
                                  {day.bookedRooms}
                                </td>
                                <td className="px-3 py-2.5 text-center font-semibold text-emerald-700">
                                  {day.availableRooms}
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  {day.occupancyRate}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </div>
                </>
              ) : null}
            </>
          )}
        </main>
      </div>
    </AppShell>
  );
}
