"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Download,
  Filter,
  Loader2,
  Minus,
  Receipt,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { BookingSource, BookingStatus, PaymentMethod } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";
import {
  BOOKING_SOURCE_LABELS,
  BOOKING_STATUS_BADGE_CLASSES,
  BOOKING_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/constants";
import { APP_TIMEZONE, formatCurrency, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type Preset = "today" | "yesterday" | "week" | "month" | "custom";
type Granularity = "day" | "week" | "month";
type SourceFilter = "ALL" | "DIRECT_GROUP" | "BOOKING_COM" | "OTHER_OTA";
type MethodFilter = "ALL" | PaymentMethod;

interface RevenueSeriesPoint {
  key: string;
  label: string;
  shortLabel: string;
  checkInCount: number;
  paymentCount: number;
  cashAmount: number;
  bankTransferAmount: number;
  cardAmount: number;
  otaCollectAmount: number;
  totalAmount: number;
  depositAmount: number;
  refundAmount: number;
  note: string;
}

interface DonutSlice {
  key: string;
  label: string;
  revenue: number;
  count?: number;
  color: string;
  share: number;
}

interface RevenueTransaction {
  id: string;
  bucketKey: string;
  bookingCode: string;
  roomNumber: string;
  roomTypeName: string;
  guestName: string;
  source: BookingSource;
  paidAt: string;
  amount: number;
  method: PaymentMethod;
  collectedBy: string;
  status: BookingStatus;
  note: string;
  isDeposit: boolean;
  isCancelledOrRefund: boolean;
}

interface RevenueReportDTO {
  preset: string;
  granularity: Granularity;
  sourceFilter: SourceFilter;
  methodFilter: MethodFilter;
  todayStr: string;
  fromStr: string;
  toStr: string;
  daysCount: number;
  periodLabel: string;
  totalRoomsCount: number;
  sellableRoomsCount: number;
  kpis: {
    totalRevenue: number;
    revenueChangePct: number | null;
    checkInCount: number;
    checkInChangePct: number | null;
    totalNightsSold: number;
    adr: number;
    adrChangePct: number | null;
    occupancyRate: number;
    occupancyChangePct: number | null;
    depositAmount: number;
    cancelledOrRefundAmount: number;
    cashAmount: number;
    bankTransferAmount: number;
    cardAmount: number;
    otaCollectAmount: number;
    cashShare: number;
    transferShare: number;
    otherPayShare: number;
    paymentCount: number;
  };
  series: RevenueSeriesPoint[];
  bySource: DonutSlice[];
  byRoomType: DonutSlice[];
  transactions: RevenueTransaction[];
}

function getTodayVn(): string {
  return formatInTimeZone(new Date(), APP_TIMEZONE, "yyyy-MM-dd");
}

function ChangeBadge({ value }: { value: number | null }) {
  if (value === null) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
        Mới phát sinh
      </span>
    );
  }
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
        <ArrowUpRight className="h-3 w-3" />+{value}%
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
        <ArrowDownRight className="h-3 w-3" />
        {value}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
      <Minus className="h-3 w-3" />0%
    </span>
  );
}

function DonutChart({
  title,
  slices,
  total,
}: {
  title: string;
  slices: DonutSlice[];
  total: number;
}) {
  const radius = 56;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;
  const nonZero = slices.filter((s) => s.revenue > 0);

  let accumulated = 0;
  const segments = nonZero.map((slice) => {
    const ratio = total > 0 ? slice.revenue / total : 0;
    const dashLength = ratio * circumference;
    const offset = -accumulated;
    accumulated += dashLength;
    return { slice, dashLength, offset };
  });

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
      <h3 className="mb-4 text-sm font-semibold text-foreground">{title}</h3>
      {total <= 0 || nonZero.length === 0 ? (
        <div className="flex h-40 items-center justify-center text-xs text-muted-foreground">
          Chưa có doanh thu trong kỳ đã chọn
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
              <circle
                cx="75"
                cy="75"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth={strokeWidth}
              />
              {segments.map(({ slice, dashLength, offset }) => (
                <circle
                  key={slice.key}
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={offset}
                  strokeLinecap="butt"
                >
                  <title>
                    {slice.label}: {formatCurrency(slice.revenue)} ({slice.share}%)
                  </title>
                </circle>
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] text-muted-foreground">Tổng thu</span>
              <span className="px-2 text-[11px] font-bold leading-tight text-foreground">
                {formatCurrency(total)}
              </span>
            </div>
          </div>

          <ul className="w-full space-y-2 text-xs">
            {slices.map((slice) => (
              <li
                key={slice.key}
                className="flex items-center justify-between gap-2"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="truncate font-medium text-foreground">
                    {slice.label}
                  </span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="font-semibold text-foreground">
                    {formatCurrency(slice.revenue)}
                  </span>{" "}
                  <span className="text-muted-foreground">({slice.share}%)</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function RevenueDashboard() {
  const [preset, setPreset] = useState<Preset>("month");
  const [fromDate, setFromDate] = useState<string>(() => {
    const t = getTodayVn();
    return `${t.slice(0, 7)}-01`;
  });
  const [toDate, setToDate] = useState<string>(getTodayVn);
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("ALL");
  const [methodFilter, setMethodFilter] = useState<MethodFilter>("ALL");

  const [data, setData] = useState<RevenueReportDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(
    null
  );
  const [hoveredBar, setHoveredBar] = useState<RevenueSeriesPoint | null>(null);

  const buildQueryString = useCallback(() => {
    const qs = new URLSearchParams({
      preset,
      granularity,
      source: sourceFilter,
      method: methodFilter,
    });
    if (preset === "custom") {
      qs.set("from", fromDate);
      qs.set("to", toDate);
    }
    return qs.toString();
  }, [preset, fromDate, toDate, granularity, sourceFilter, methodFilter]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSelectedBucketKey(null);
    try {
      const res = await fetch(`/api/reports/revenue?${buildQueryString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể tải báo cáo doanh thu.");
        return;
      }
      setData(json as RevenueReportDTO);
    } catch {
      setError("Không thể kết nối máy chủ để tải báo cáo doanh thu.");
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const maxBarValue = useMemo(() => {
    if (!data || data.series.length === 0) return 0;
    return Math.max(...data.series.map((s) => s.totalAmount), 0);
  }, [data]);

  const displayedTransactions = useMemo(() => {
    if (!data) return [];
    if (!selectedBucketKey) return data.transactions;
    return data.transactions.filter((t) => t.bucketKey === selectedBucketKey);
  }, [data, selectedBucketKey]);

  const selectedBucketLabel = useMemo(() => {
    if (!data || !selectedBucketKey) return null;
    return data.series.find((s) => s.key === selectedBucketKey)?.label ?? null;
  }, [data, selectedBucketKey]);

  const exportUrl = `/api/exports/room-revenue?${buildQueryString()}`;

  return (
    <div className="space-y-5">
      {/* 1. Thanh bộ lọc & chế độ xem */}
      <section className="space-y-3 rounded-xl border bg-card p-3.5 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "today", label: "Hôm nay" },
                { id: "yesterday", label: "Hôm qua" },
                { id: "week", label: "Tuần này" },
                { id: "month", label: "Tháng này" },
                { id: "custom", label: "Tùy chọn" },
              ] as Array<{ id: Preset; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm",
                  preset === item.id
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-transparent bg-secondary/60 text-muted-foreground hover:bg-secondary hover:text-foreground"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={exportUrl}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              Xuất Excel / CSV
            </a>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="rounded-md border p-2 hover:bg-muted disabled:opacity-60"
              aria-label="Làm mới báo cáo doanh thu"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
          </div>
        </div>

        {preset === "custom" && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-secondary/30 px-3 py-2 text-xs">
            <span className="font-medium text-muted-foreground">Từ ngày:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => e.target.value && setFromDate(e.target.value)}
              className="rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium"
            />
            <span className="font-medium text-muted-foreground">Đến ngày:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => e.target.value && setToDate(e.target.value)}
              className="rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t pt-3">
          {/* Độ chi tiết */}
          <div className="flex items-center gap-1 rounded-md border bg-secondary/40 p-0.5">
            {(
              [
                { id: "day", label: "Theo Ngày" },
                { id: "week", label: "Theo Tuần" },
                { id: "month", label: "Theo Tháng" },
              ] as Array<{ id: Granularity; label: string }>
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGranularity(g.id)}
                className={cn(
                  "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                  granularity === g.id
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {g.label}
              </button>
            ))}
          </div>

          {/* Bộ lọc phụ */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
              <Filter className="h-3.5 w-3.5" />
              Lọc:
            </span>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
              className="rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium"
              aria-label="Lọc nguồn khách"
            >
              <option value="ALL">Tất cả nguồn khách</option>
              <option value="DIRECT_GROUP">Trực tiếp / Khách lẻ</option>
              <option value="BOOKING_COM">Booking.com</option>
              <option value="OTHER_OTA">OTA khác (Agoda)</option>
            </select>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as MethodFilter)}
              className="rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium"
              aria-label="Lọc phương thức thanh toán"
            >
              <option value="ALL">Tất cả phương thức</option>
              <option value="CASH">Tiền mặt</option>
              <option value="BANK_TRANSFER">Chuyển khoản / VietQR</option>
              <option value="CARD">Thẻ</option>
              <option value="OTA_COLLECT">Thu hộ OTA</option>
            </select>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border bg-card p-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tổng hợp doanh thu thực thu...
        </div>
      ) : data ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Kỳ đang xem:{" "}
              <strong className="text-foreground">{data.periodLabel}</strong>{" "}
              ({data.daysCount} ngày • giờ Việt Nam UTC+7)
            </span>
            <span>
              Nguyên tắc: <strong>Thực thu theo ngày thanh toán khi nhận phòng</strong>
            </span>
          </div>

          {/* 2. Bốn thẻ KPI tổng quan */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* KPI 1 */}
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Tổng doanh thu thực thu
                </span>
                <Wallet className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-emerald-700">
                  {formatCurrency(data.kpis.totalRevenue)}
                </span>
                <ChangeBadge value={data.kpis.revenueChangePct} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                <span>
                  Tiền cọc:{" "}
                  <strong className="text-foreground">
                    {formatCurrency(data.kpis.depositAmount)}
                  </strong>
                </span>
                {data.kpis.cancelledOrRefundAmount > 0 && (
                  <span className="text-rose-600">
                    Hoàn/hủy: {formatCurrency(data.kpis.cancelledOrRefundAmount)}
                  </span>
                )}
              </div>
            </div>

            {/* KPI 2 */}
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Số lượt nhận phòng
                </span>
                <Users className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-foreground">
                  {data.kpis.checkInCount}{" "}
                  <span className="text-sm font-medium text-muted-foreground">
                    lượt
                  </span>
                </span>
                <ChangeBadge value={data.kpis.checkInChangePct} />
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Số đêm phòng bán được:{" "}
                <strong className="text-foreground">
                  {data.kpis.totalNightsSold} đêm
                </strong>{" "}
                ({data.kpis.paymentCount} giao dịch)
              </p>
            </div>

            {/* KPI 3 */}
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Giá trung bình / phòng (ADR)
                </span>
                <TrendingUp className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-primary">
                  {formatCurrency(data.kpis.adr)}
                </span>
                <ChangeBadge value={data.kpis.adrChangePct} />
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Công suất lấp đầy:{" "}
                <strong className="text-foreground">
                  {data.kpis.occupancyRate}%
                </strong>{" "}
                (trên {data.sellableRoomsCount}/{data.totalRoomsCount} phòng)
              </p>
            </div>

            {/* KPI 4 */}
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Cơ cấu thanh toán nhanh
                </span>
                <CreditCard className="h-4 w-4 text-blue-600" />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2 text-xs font-semibold">
                <span className="text-emerald-700">
                  Tiền mặt: {data.kpis.cashShare}%
                </span>
                <span className="text-blue-700">
                  CK / VietQR: {data.kpis.transferShare}%
                </span>
              </div>
              <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="bg-emerald-600 transition-all"
                  style={{ width: `${data.kpis.cashShare}%` }}
                />
                <div
                  className="bg-blue-600 transition-all"
                  style={{ width: `${data.kpis.transferShare}%` }}
                />
                <div
                  className="bg-amber-500 transition-all"
                  style={{ width: `${data.kpis.otherPayShare}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
                <span>{formatCurrency(data.kpis.cashAmount)}</span>
                <span>{formatCurrency(data.kpis.bankTransferAmount)}</span>
              </div>
            </div>
          </section>

          {/* 3. Biểu đồ cột doanh thu */}
          <section className="relative rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <BarChart3 className="h-4 w-4 text-primary" />
                  Biểu đồ doanh thu thực thu (
                  {granularity === "day"
                    ? "Theo Ngày"
                    : granularity === "week"
                      ? "Theo Tuần"
                      : "Theo Tháng"}
                  )
                </h2>
                <p className="text-xs text-muted-foreground">
                  Rê chuột để xem chi tiết • Bấm vào cột để đối soát giao dịch của mốc đó
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
                  Tiền mặt
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
                  Chuyển khoản
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                  Thẻ / OTA
                </span>
              </div>
            </div>

            {hoveredBar && (
              <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border bg-secondary/40 px-3 py-2 text-xs">
                <span className="font-bold text-foreground">
                  {hoveredBar.label}
                </span>
                <span>
                  Tổng:{" "}
                  <strong className="text-emerald-700">
                    {formatCurrency(hoveredBar.totalAmount)}
                  </strong>
                </span>
                <span>
                  Tiền mặt:{" "}
                  <strong>{formatCurrency(hoveredBar.cashAmount)}</strong>
                </span>
                <span>
                  Chuyển khoản:{" "}
                  <strong>
                    {formatCurrency(hoveredBar.bankTransferAmount)}
                  </strong>
                </span>
                <span>
                  Số phòng nhận:{" "}
                  <strong>{hoveredBar.checkInCount} lượt</strong>
                </span>
              </div>
            )}

            <div className="overflow-x-auto pb-2">
              <div
                className={cn(
                  "flex h-60 items-end gap-1.5 pt-4",
                  data.series.length > 16 ? "min-w-[820px]" : "min-w-full"
                )}
              >
                {data.series.map((pt) => {
                  const pct =
                    maxBarValue > 0
                      ? Math.max(
                          (pt.totalAmount / maxBarValue) * 100,
                          pt.totalAmount > 0 ? 4 : 0
                        )
                      : 0;
                  const cashRatio =
                    pt.totalAmount > 0
                      ? (pt.cashAmount / pt.totalAmount) * 100
                      : 0;
                  const bankRatio =
                    pt.totalAmount > 0
                      ? (pt.bankTransferAmount / pt.totalAmount) * 100
                      : 0;
                  const otherRatio = Math.max(0, 100 - cashRatio - bankRatio);
                  const isSelected = selectedBucketKey === pt.key;

                  return (
                    <button
                      key={pt.key}
                      type="button"
                      onMouseEnter={() => setHoveredBar(pt)}
                      onMouseLeave={() => setHoveredBar(null)}
                      onFocus={() => setHoveredBar(pt)}
                      onClick={() =>
                        setSelectedBucketKey((prev) =>
                          prev === pt.key ? null : pt.key
                        )
                      }
                      className={cn(
                        "group flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-md px-0.5 transition-colors",
                        isSelected && "bg-primary/10 ring-1 ring-primary/40"
                      )}
                      title={`${pt.label}\nTổng: ${formatCurrency(pt.totalAmount)}\nTiền mặt: ${formatCurrency(pt.cashAmount)}\nChuyển khoản: ${formatCurrency(pt.bankTransferAmount)}\nSố phòng nhận: ${pt.checkInCount}`}
                    >
                      <span className="text-[10px] font-medium text-muted-foreground group-hover:text-foreground">
                        {pt.totalAmount > 0
                          ? pt.totalAmount >= 1_000_000
                            ? `${(pt.totalAmount / 1_000_000).toFixed(1)}tr`
                            : `${Math.round(pt.totalAmount / 1000)}k`
                          : ""}
                      </span>
                      <div className="flex w-full max-w-12 flex-1 items-end rounded-t bg-secondary/50">
                        {pt.totalAmount > 0 && (
                          <div
                            className="flex w-full flex-col-reverse overflow-hidden rounded-t transition-all"
                            style={{ height: `${pct}%` }}
                          >
                            {cashRatio > 0 && (
                              <div
                                className="w-full bg-emerald-600"
                                style={{ height: `${cashRatio}%` }}
                              />
                            )}
                            {bankRatio > 0 && (
                              <div
                                className="w-full bg-blue-600"
                                style={{ height: `${bankRatio}%` }}
                              />
                            )}
                            {otherRatio > 0 && (
                              <div
                                className="w-full bg-amber-500"
                                style={{ height: `${otherRatio}%` }}
                              />
                            )}
                          </div>
                        )}
                      </div>
                      <span className="truncate text-[10px] text-muted-foreground group-hover:text-foreground">
                        {pt.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4. Biểu đồ tròn (Donut Charts) */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DonutChart
              title="Tỷ trọng doanh thu theo nguồn khách"
              slices={data.bySource}
              total={data.kpis.totalRevenue}
            />
            <DonutChart
              title="Tỷ trọng doanh thu theo loại phòng"
              slices={data.byRoomType}
              total={data.kpis.totalRevenue}
            />
          </section>

          {/* 5. Bảng tổng hợp theo kỳ */}
          <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5">
              <div>
                <h2 className="text-base font-semibold">
                  Bảng tổng hợp doanh thu thực thu (
                  {granularity === "day"
                    ? "Theo Ngày"
                    : granularity === "week"
                      ? "Theo Tuần"
                      : "Theo Tháng"}
                  )
                </h2>
                <p className="text-xs text-muted-foreground">
                  Bấm vào một dòng để xem đối soát chi tiết các giao dịch trong kỳ đó
                </p>
              </div>
              {selectedBucketKey && (
                <button
                  type="button"
                  onClick={() => setSelectedBucketKey(null)}
                  className="inline-flex items-center gap-1 rounded-md border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                  Bỏ lọc kỳ
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Kỳ</th>
                    <th className="px-3 py-2.5 text-center">Lượt nhận phòng</th>
                    <th className="px-3 py-2.5 text-right">Tiền mặt</th>
                    <th className="px-3 py-2.5 text-right">Chuyển khoản</th>
                    <th className="px-3 py-2.5 text-right">Tổng thực thu</th>
                    <th className="px-4 py-2.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.series.map((row) => {
                    const isSelected = selectedBucketKey === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() =>
                          setSelectedBucketKey((prev) =>
                            prev === row.key ? null : row.key
                          )
                        }
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-muted/60",
                          isSelected && "bg-primary/10",
                          row.totalAmount === 0 && "text-muted-foreground"
                        )}
                      >
                        <td className="px-4 py-2.5 font-medium text-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            {isSelected && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                            )}
                            {row.label}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums">
                          {row.checkInCount}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatCurrency(row.cashAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatCurrency(row.bankTransferAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-700">
                          {formatCurrency(row.totalAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          {row.note || "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 bg-secondary/40 font-semibold">
                  <tr>
                    <td className="px-4 py-2.5">Tổng cộng</td>
                    <td className="px-3 py-2.5 text-center tabular-nums">
                      {data.kpis.checkInCount}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatCurrency(data.kpis.cashAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatCurrency(data.kpis.bankTransferAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                      {formatCurrency(data.kpis.totalRevenue)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {data.kpis.cardAmount > 0 || data.kpis.otaCollectAmount > 0
                        ? `Thẻ/OTA: ${formatCurrency(data.kpis.cardAmount + data.kpis.otaCollectAmount)}`
                        : ""}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* 6. Bảng đối soát giao dịch chi tiết */}
          <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Receipt className="h-4 w-4 text-primary" />
                  Bảng đối soát giao dịch chi tiết
                  {selectedBucketLabel && (
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                      {selectedBucketLabel}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Hiển thị {displayedTransactions.length} giao dịch thanh toán
                </p>
              </div>
              {selectedBucketKey && (
                <button
                  type="button"
                  onClick={() => setSelectedBucketKey(null)}
                  className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                >
                  Xem toàn bộ kỳ
                </button>
              )}
            </div>
            {displayedTransactions.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Không có giao dịch thanh toán nào trong khoảng đã chọn.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs sm:text-sm">
                  <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Mã đặt phòng</th>
                      <th className="px-3 py-2.5">Phòng</th>
                      <th className="px-3 py-2.5">Tên khách</th>
                      <th className="px-3 py-2.5">Giờ thanh toán</th>
                      <th className="px-3 py-2.5 text-right">Số tiền</th>
                      <th className="px-3 py-2.5">Phương thức</th>
                      <th className="px-3 py-2.5">Nhân viên thu</th>
                      <th className="px-4 py-2.5">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {displayedTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-muted/40">
                        <td className="px-4 py-2.5 font-mono text-xs font-semibold text-foreground">
                          {tx.bookingCode}
                          <div className="font-sans text-[10px] font-normal text-muted-foreground">
                            {BOOKING_SOURCE_LABELS[tx.source]}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-medium">
                          {tx.roomNumber}
                          <div className="text-[10px] text-muted-foreground">
                            {tx.roomTypeName}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">{tx.guestName}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-muted-foreground">
                          {formatDateTime(tx.paidAt)}
                        </td>
                        <td
                          className={cn(
                            "whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums",
                            tx.isCancelledOrRefund
                              ? "text-rose-600"
                              : "text-emerald-700"
                          )}
                        >
                          {formatCurrency(tx.amount)}
                          {tx.isDeposit && (
                            <div className="text-[10px] font-medium text-amber-700">
                              Tiền cọc
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {PAYMENT_METHOD_LABELS[tx.method]}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {tx.collectedBy}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={cn(
                              "inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium",
                              BOOKING_STATUS_BADGE_CLASSES[tx.status]
                            )}
                          >
                            {BOOKING_STATUS_LABELS[tx.status]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
