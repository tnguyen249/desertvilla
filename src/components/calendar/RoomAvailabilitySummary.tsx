"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
} from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { APP_TIMEZONE } from "@/lib/format";
import { cn } from "@/lib/utils";

interface DailyStat {
  date: string;
  total: number;
  occupied: number;
  available: number;
}

interface RoomTypeRow {
  roomTypeId: string;
  name: string;
  basePrice: number;
  roomCount: number;
  totalRoomNights: number;
  occupiedRoomNights: number;
  availableRoomNights: number;
  occupancyRate: number;
  daily: DailyStat[];
}

interface AvailabilitySummaryDTO {
  mode: "week" | "month";
  anchor: string;
  todayStr: string;
  label: string;
  daysCount: number;
  dates: string[];
  roomTypes: RoomTypeRow[];
  totals: {
    roomCount: number;
    totalRoomNights: number;
    occupiedRoomNights: number;
    availableRoomNights: number;
    occupancyRate: number;
    daily: DailyStat[];
  };
}

interface RoomAvailabilitySummaryProps {
  refreshTrigger?: unknown;
}

function getTodayVn(): string {
  return formatInTimeZone(new Date(), APP_TIMEZONE, "yyyy-MM-dd");
}

function shiftAnchor(
  anchor: string,
  mode: "week" | "month",
  direction: -1 | 1
): string {
  const [y, m, d] = anchor.split("-").map(Number);
  if (mode === "week") {
    return new Date(Date.UTC(y, m - 1, d + direction * 7))
      .toISOString()
      .slice(0, 10);
  }
  const shifted = new Date(Date.UTC(y, m - 1 + direction, 1));
  return shifted.toISOString().slice(0, 10);
}

function getWeekdayShort(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const labels = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  return labels[day] ?? "";
}

function getDayMonthShort(dateStr: string): string {
  const [, m, d] = dateStr.split("-");
  return `${d}/${m}`;
}

function getCellClass(available: number, total: number): string {
  if (total === 0) return "bg-muted/40 text-muted-foreground";
  if (available === 0) return "bg-rose-50 text-rose-700 font-semibold";
  if (available <= 2) return "bg-amber-50 text-amber-800 font-semibold";
  return "bg-emerald-50/70 text-emerald-800 font-medium";
}

export function RoomAvailabilitySummary({
  refreshTrigger,
}: RoomAvailabilitySummaryProps) {
  const [expanded, setExpanded] = useState(true);
  const [mode, setMode] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState<string>(getTodayVn);
  const [summary, setSummary] = useState<AvailabilitySummaryDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ mode, anchor });
      const res = await fetch(`/api/rooms/availability-summary?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể tải thống kê phòng trống.");
        return;
      }
      setSummary(json as AvailabilitySummaryDTO);
    } catch {
      setError("Không thể kết nối máy chủ khi tải thống kê phòng trống.");
    } finally {
      setLoading(false);
    }
  }, [mode, anchor]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, refreshTrigger]);

  return (
    <section className="overflow-hidden rounded-lg border bg-card shadow-sm print:hidden">
      {/* Header panel */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-secondary/40 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-2 text-left text-sm font-semibold text-foreground hover:text-primary"
        >
          <BarChart3 className="h-4 w-4 text-primary" />
          <span>Thống kê phòng trống theo hạng phòng</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chuyển chế độ tuần / tháng */}
          <div className="flex rounded-md border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setMode("week")}
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "week"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Theo tuần
            </button>
            <button
              type="button"
              onClick={() => setMode("month")}
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "month"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Theo tháng
            </button>
          </div>

          {/* Điều hướng kỳ */}
          <div className="flex items-center rounded-md border bg-background">
            <button
              type="button"
              onClick={() => setAnchor((prev) => shiftAnchor(prev, mode, -1))}
              className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={mode === "week" ? "Tuần trước" : "Tháng trước"}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[130px] px-2 text-center text-xs font-semibold text-foreground">
              {summary?.label ?? "Đang tải..."}
            </span>
            <button
              type="button"
              onClick={() => setAnchor((prev) => shiftAnchor(prev, mode, 1))}
              className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={mode === "week" ? "Tuần sau" : "Tháng sau"}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAnchor(getTodayVn())}
            className="rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Hiện tại
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3 p-4">
          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {loading && !summary ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tính toán phòng trống theo hạng phòng...
            </div>
          ) : summary ? (
            <>
              {/* Thẻ tổng quan từng hạng phòng */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {summary.roomTypes.map((rt) => (
                  <div
                    key={rt.roomTypeId}
                    className="rounded-lg border bg-background p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {rt.name}
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {rt.roomCount} phòng
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs text-muted-foreground">
                      Còn trống:{" "}
                      <span className="font-bold text-emerald-700">
                        {rt.availableRoomNights}
                      </span>
                      /{rt.totalRoomNights} đêm-phòng
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${rt.occupancyRate}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-foreground">
                        {rt.occupancyRate}% đầy
                      </span>
                    </div>
                  </div>
                ))}

                {/* Thẻ tổng cộng */}
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-primary">
                      Tổng toàn khách sạn
                    </span>
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      {summary.totals.roomCount} phòng
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs text-foreground">
                    Còn trống:{" "}
                    <span className="font-bold text-emerald-700">
                      {summary.totals.availableRoomNights}
                    </span>
                    /{summary.totals.totalRoomNights} đêm-phòng
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-primary/20">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${summary.totals.occupancyRate}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-bold text-primary">
                      {summary.totals.occupancyRate}% đầy
                    </span>
                  </div>
                </div>
              </div>

              {/* Bảng chi tiết theo từng ngày */}
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-center text-xs">
                  <thead>
                    <tr className="border-b bg-secondary/60 text-muted-foreground">
                      <th className="sticky left-0 z-10 min-w-[120px] border-r bg-secondary px-3 py-2 text-left font-semibold text-foreground">
                        Hạng phòng
                      </th>
                      {summary.dates.map((dateStr) => {
                        const isToday = dateStr === summary.todayStr;
                        return (
                          <th
                            key={dateStr}
                            className={cn(
                              "min-w-[54px] border-r px-1.5 py-1.5 font-medium",
                              isToday && "bg-primary/15 font-bold text-primary"
                            )}
                          >
                            <div>{getWeekdayShort(dateStr)}</div>
                            <div className="text-[11px]">
                              {getDayMonthShort(dateStr)}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {summary.roomTypes.map((rt) => (
                      <tr key={rt.roomTypeId}>
                        <td className="sticky left-0 z-10 border-r bg-card px-3 py-2 text-left font-semibold text-foreground">
                          {rt.name}{" "}
                          <span className="text-[11px] font-normal text-muted-foreground">
                            ({rt.roomCount})
                          </span>
                        </td>
                        {rt.daily.map((cell) => {
                          const isToday = cell.date === summary.todayStr;
                          return (
                            <td
                              key={cell.date}
                              title={`${rt.name} ngày ${getDayMonthShort(cell.date)}: trống ${cell.available}/${cell.total} phòng (đã đặt ${cell.occupied})`}
                              className={cn(
                                "border-r px-1 py-1.5",
                                getCellClass(cell.available, cell.total),
                                isToday && "ring-1 ring-inset ring-primary/60"
                              )}
                            >
                              {cell.available}/{cell.total}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    <tr className="border-t-2 bg-secondary/40 font-semibold">
                      <td className="sticky left-0 z-10 border-r bg-secondary px-3 py-2 text-left text-foreground">
                        Tổng trống
                      </td>
                      {summary.totals.daily.map((cell) => {
                        const isToday = cell.date === summary.todayStr;
                        return (
                          <td
                            key={cell.date}
                            title={`Tổng ngày ${getDayMonthShort(cell.date)}: trống ${cell.available}/${cell.total} phòng`}
                            className={cn(
                              "border-r px-1 py-1.5",
                              getCellClass(cell.available, cell.total),
                              isToday && "ring-1 ring-inset ring-primary"
                            )}
                          >
                            {cell.available}/{cell.total}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span>
                  Định dạng ô: <strong>Còn trống / Tổng số phòng</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded bg-emerald-200" />
                  Còn nhiều (&gt; 2 phòng)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded bg-amber-200" />
                  Sắp hết (1–2 phòng)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded bg-rose-200" />
                  Hết phòng (0)
                </span>
              </div>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
