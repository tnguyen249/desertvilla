"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  Home,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { BookingSource, PaymentMethod } from "@prisma/client";
import { BOOKING_SOURCE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/format";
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

interface ReportsDTO {
  range: "day" | "week" | "month";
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
}

const SOURCE_BAR_COLORS: Record<BookingSource, string> = {
  DIRECT: "bg-emerald-600",
  WALK_IN: "bg-emerald-500",
  FACEBOOK: "bg-teal-500",
  BOOKING_COM: "bg-blue-600",
  AGODA: "bg-sky-500",
};

export function ReportsClient() {
  const [activeTab, setActiveTab] = useState<"revenue" | "occupancy">("revenue");
  const [range, setRange] = useState<"day" | "week" | "month">("week");
  const [data, setData] = useState<ReportsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports?range=${range}`, {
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
  }, [range]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const directShare =
    data && data.totalRevenue > 0
      ? Math.round((data.directGroupRevenue / data.totalRevenue) * 100)
      : 0;
  const otaShare =
    data && data.totalRevenue > 0 ? Math.max(0, 100 - directShare) : 0;

  return (
    <AppShell>
      <div className="pb-6">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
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
                Báo cáo doanh thu & công suất
              </h1>
              <p className="text-xs text-muted-foreground">
                Theo dõi hiệu suất DesertVilla (múi giờ Asia/Ho_Chi_Minh)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "occupancy" && (
              <>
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
              </>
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
        <div
          className="flex border-b"
          role="tablist"
          aria-label="Chế độ xem báo cáo"
        >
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
            Báo cáo doanh thu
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
            <BarChart3 className="h-4 w-4" />
            Công suất & Dự báo
          </button>
        </div>

        {activeTab === "revenue" ? (
          <RevenueDashboard />
        ) : (
        <>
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
            {/* KPI cards - dễ đọc bằng 1 tay trên điện thoại */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Công suất phòng trung bình</span>
                  <TrendingUp className="h-4 w-4 text-primary" />
                </div>
                <div className="mt-2 text-3xl font-bold text-foreground">
                  {data.averageOccupancy}%
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tính trên {data.sellableRoomsCount}/{data.totalRoomsCount}{" "}
                  phòng đang kinh doanh
                </p>
              </div>

              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Doanh thu theo đêm trong kỳ</span>
                  <Wallet className="h-4 w-4 text-primary" />
                </div>
                <div className="mt-2 text-2xl font-bold text-primary">
                  {formatCurrency(data.totalRevenue)}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Phòng: {formatCurrency(data.roomRevenue ?? data.totalRevenue)} • Phụ thu:{" "}
                  {formatCurrency(data.extraChargeRevenue ?? 0)}
                </p>
              </div>

              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Thực thu tiền phòng</span>
                  <Wallet className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-emerald-700">
                  {formatCurrency(data.totalCollected)}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {data.totalPaymentCount ?? 0} giao dịch • Khách thanh toán trước khi nhận phòng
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
                        {formatCurrency(data.collectedByMethod?.[method] ?? 0)}
                      </div>
                    </div>
                  )
                )}
              </section>
            )}

            {/* Biểu đồ công suất phòng (%) */}
            <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  Biểu đồ công suất phòng (
                  {range === "day"
                    ? "Hôm nay"
                    : range === "week"
                      ? "7 ngày"
                      : "30 ngày"}
                  )
                </h2>
                <span className="text-xs text-muted-foreground">Đơn vị: %</span>
              </div>

              <div className="overflow-x-auto pb-2">
                <div
                  className={cn(
                    "flex h-56 items-end gap-1.5 pt-6",
                    range === "month" ? "min-w-[780px]" : "min-w-full"
                  )}
                >
                  {data.occupancySeries.map((pt) => (
                    <div
                      key={pt.dateStr}
                      className="flex flex-1 flex-col items-center justify-end gap-1 h-full"
                      title={`${pt.fullDate}: ${pt.occupancyRate}% (${pt.occupied} phòng đang đặt, ${pt.available} phòng trống)`}
                    >
                      <span className="text-[10px] font-semibold text-foreground">
                        {pt.occupancyRate > 0 ? `${pt.occupancyRate}%` : ""}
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

            {/* Bảng thống kê doanh thu tiền phòng theo ngày (thực thu khi nhận phòng) */}
            {data.dailyRevenueSeries && data.dailyRevenueSeries.length > 0 && (
              <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5">
                  <div>
                    <h2 className="text-base font-semibold">
                      Thống kê doanh thu tiền phòng theo{" "}
                      {range === "day"
                        ? "ngày"
                        : range === "week"
                          ? "tuần (7 ngày)"
                          : "tháng (30 ngày)"}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Tính theo ngày khách thanh toán trước khi nhận phòng
                    </p>
                  </div>
                  <a
                    href={`/api/exports/room-revenue?preset=${range === "day" ? "today" : range}&granularity=day`}
                    className="inline-flex items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                  >
                    Tải file CSV
                  </a>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">Ngày</th>
                        <th className="px-3 py-2.5 text-center">Số GD</th>
                        <th className="px-3 py-2.5 text-right">Tiền mặt</th>
                        <th className="px-3 py-2.5 text-right">Chuyển khoản</th>
                        <th className="px-3 py-2.5 text-right">Thẻ</th>
                        <th className="px-3 py-2.5 text-right">Thu hộ OTA</th>
                        <th className="px-4 py-2.5 text-right">Tổng thực thu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.dailyRevenueSeries.map((row) => (
                        <tr
                          key={row.dateStr}
                          className={cn(
                            row.collectedAmount > 0
                              ? "bg-card"
                              : "text-muted-foreground"
                          )}
                        >
                          <td className="px-4 py-2.5 font-medium text-foreground">
                            {row.fullDate}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {row.paymentCount}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {formatCurrency(row.cashAmount)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {formatCurrency(row.bankTransferAmount)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {formatCurrency(row.cardAmount)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {formatCurrency(row.otaCollectAmount)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                            {formatCurrency(row.collectedAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 bg-secondary/40 font-semibold">
                      <tr>
                        <td className="px-4 py-2.5">Tổng cộng</td>
                        <td className="px-3 py-2.5 text-center">
                          {data.totalPaymentCount ?? 0}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {formatCurrency(data.collectedByMethod?.CASH ?? 0)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {formatCurrency(
                            data.collectedByMethod?.BANK_TRANSFER ?? 0
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {formatCurrency(data.collectedByMethod?.CARD ?? 0)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {formatCurrency(
                            data.collectedByMethod?.OTA_COLLECT ?? 0
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right text-emerald-700">
                          {formatCurrency(data.totalCollected)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Doanh thu theo nguồn */}
              <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
                <h2 className="mb-4 text-base font-semibold">
                  Doanh thu theo nguồn đặt phòng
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
                        <th className="px-3 py-2.5 text-center">Đã đặt</th>
                        <th className="px-3 py-2.5 text-center">Còn trống</th>
                        <th className="px-4 py-2.5 text-right">Công suất</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.forecast7Days.map((day) => (
                        <tr
                          key={day.dateStr}
                          className={cn(day.isToday && "bg-primary/5 font-semibold")}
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
