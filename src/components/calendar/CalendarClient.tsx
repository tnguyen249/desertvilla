"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Home,
  Plus,
  RefreshCw,
  Settings,
} from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import type {
  BookingDTO,
  CalendarResponseDTO,
  RoomDTO,
} from "@/types/calendar";
import {
  BOOKING_SOURCE_LABELS,
  HOUSEKEEPING_DOT_COLORS,
  HOUSEKEEPING_LABELS,
  getBookingBarClasses,
} from "@/lib/constants";
import { APP_TIMEZONE, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { QuickBookingModal } from "@/components/calendar/QuickBookingModal";
import { BookingDetailDrawer } from "@/components/calendar/BookingDetailDrawer";
import { RoomAvailabilitySummary } from "@/components/calendar/RoomAvailabilitySummary";
import { OverbookingAlertBell } from "@/components/ota/OverbookingAlertBell";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

function addDaysStr(dateStr: string, offset: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

function getWeekdayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const map = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  return map[day] ?? "";
}

function toVnDateStr(iso: string): string {
  return formatInTimeZone(new Date(iso), APP_TIMEZONE, "yyyy-MM-dd");
}

function diffDaysStr(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round(
    (Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / (1000 * 60 * 60 * 24)
  );
}

function getTodayVn(): string {
  return formatInTimeZone(new Date(), APP_TIMEZONE, "yyyy-MM-dd");
}

export function CalendarClient() {
  const [startDate, setStartDate] = useState<string>(getTodayVn);
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [zone, setZone] = useState<string>("ALL");
  const [roomTypeId, setRoomTypeId] = useState<string>("ALL");
  const [data, setData] = useState<CalendarResponseDTO | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Tab hiển thị chính: Sơ đồ lịch phòng hoặc Thống kê phòng trống
  const [activeTab, setActiveTab] = useState<"timeline" | "availability">("timeline");

  // State modal / drawer & OTA sync
  const [createOpen, setCreateOpen] = useState(false);
  const [createRoomId, setCreateRoomId] = useState("");
  const [createCheckInDate, setCreateCheckInDate] = useState(getTodayVn);
  const [selectedBooking, setSelectedBooking] = useState<BookingDTO | null>(null);
  const [syncingOta, setSyncingOta] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [deniedNotice, setDeniedNotice] = useState(false);
  const [alertRefreshKey, setAlertRefreshKey] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("denied") === "1") {
      setDeniedNotice(true);
      params.delete("denied");
      const cleanSearch = params.toString();
      const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}`;
      window.history.replaceState({}, "", nextUrl);
    }
  }, []);

  const fetchCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        start: startDate,
        days: String(days),
        zone,
        roomTypeId,
      });
      const res = await fetch(`/api/calendar?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể tải dữ liệu lịch phòng.");
        return;
      }
      setData(json as CalendarResponseDTO);
    } catch {
      setError(
        "Không thể kết nối cơ sở dữ liệu. Vui lòng kiểm tra file .env (Supabase)."
      );
    } finally {
      setLoading(false);
    }
  }, [startDate, days, zone, roomTypeId]);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar]);

  const dateList = useMemo(() => {
    return Array.from({ length: days }, (_, idx) => addDaysStr(startDate, idx));
  }, [startDate, days]);

  const bookingsByRoom = useMemo(() => {
    const map = new Map<string, BookingDTO[]>();
    if (!data) return map;
    for (const booking of data.bookings) {
      const list = map.get(booking.roomId) ?? [];
      list.push(booking);
      map.set(booking.roomId, list);
    }
    return map;
  }, [data]);

  const openQuickCreate = (room: RoomDTO | null, dateStr: string) => {
    setCreateRoomId(room?.id ?? data?.rooms[0]?.id ?? "");
    setCreateCheckInDate(dateStr);
    setCreateOpen(true);
  };

  const handleSyncOta = async () => {
    setSyncingOta(true);
    setSyncNotice(null);
    setError(null);
    try {
      const res = await fetch("/api/ota/sync", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Đồng bộ OTA thất bại.");
        return;
      }
      const s = json.summary;
      setSyncNotice(
        `Đã đồng bộ ${s.syncedRooms} phòng: tạo mới ${s.created}, cập nhật ${s.updated}, hủy ${s.cancelled}, cảnh báo trùng ${s.alerts}.`
      );
      setAlertRefreshKey((prev) => prev + 1);
      await fetchCalendar();
    } catch {
      setError("Không thể thực hiện đồng bộ OTA. Vui lòng thử lại.");
    } finally {
      setSyncingOta(false);
    }
  };

  const colWidth = days === 7 ? 128 : days === 14 ? 96 : 68;
  const stickyWidth = 192;
  const totalGridWidth = stickyWidth + colWidth * days;

  return (
    <AppShell>
      <div className="min-h-screen bg-background">
      {/* Header ứng dụng */}
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-md border p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Về trang chủ"
            >
              <Home className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
                <CalendarDays className="h-5 w-5 text-primary" />
                Lịch phòng DesertVilla
              </h1>
              <p className="text-xs text-muted-foreground">
                Sơ đồ đặt phòng theo dòng thời gian • Nhấn ô trống để tạo đơn nhanh
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800">
                Phòng trống hôm nay: {data.availableTodayCount}/
                {data.totalRoomsCount}
              </div>
            )}
            <OverbookingAlertBell refreshKey={alertRefreshKey} />
            <Link
              href="/settings/ota"
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
              title="Cài đặt đồng bộ iCal 2 chiều"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Cài đặt OTA</span>
            </Link>
            <button
              type="button"
              onClick={handleSyncOta}
              disabled={syncingOta}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-60"
            >
              <RefreshCw
                className={cn("h-4 w-4", syncingOta && "animate-spin")}
              />
              {syncingOta ? "Đang đồng bộ..." : "Đồng bộ ngay"}
            </button>
            <button
              type="button"
              onClick={() => openQuickCreate(null, startDate)}
              disabled={!data || data.rooms.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Tạo đặt phòng
            </button>
            <UserSessionBar compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 print:p-0">
        {deniedNotice && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 print:hidden">
            <span>
              Tài khoản của bạn không có quyền truy cập mục Báo cáo hoặc Cài đặt OTA (chỉ dành cho Quản lý / Quản trị viên).
            </span>
            <button
              type="button"
              onClick={() => setDeniedNotice(false)}
              className="shrink-0 rounded px-2 py-1 text-xs font-medium hover:bg-amber-100"
            >
              Đóng
            </button>
          </div>
        )}
        {/* Thanh chuyển tab: Sơ đồ lịch phòng / Thống kê phòng trống */}
        <div className="flex border-b print:hidden" role="tablist" aria-label="Chế độ xem lịch phòng">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "timeline"}
            onClick={() => setActiveTab("timeline")}
            className={cn(
              "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
              activeTab === "timeline"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <CalendarDays className="h-4 w-4" />
            Sơ đồ lịch phòng
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "availability"}
            onClick={() => setActiveTab("availability")}
            className={cn(
              "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
              activeTab === "availability"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <BarChart3 className="h-4 w-4" />
            Thống kê phòng trống
          </button>
        </div>

        {activeTab === "availability" ? (
          <RoomAvailabilitySummary refreshTrigger={data} />
        ) : (
        <>
        {/* Thanh công cụ lọc & chuyển ngày */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3 shadow-sm print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-md border bg-background">
              <button
                type="button"
                onClick={() => setStartDate((prev) => addDaysStr(prev, -days))}
                className="p-2 hover:bg-muted"
                aria-label="Khoảng ngày trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  if (e.target.value) setStartDate(e.target.value);
                }}
                className="bg-transparent px-2 py-1.5 text-sm font-medium focus:outline-none"
                aria-label="Chọn ngày bắt đầu"
              />
              <button
                type="button"
                onClick={() => setStartDate((prev) => addDaysStr(prev, days))}
                className="p-2 hover:bg-muted"
                aria-label="Khoảng ngày tiếp theo"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStartDate(getTodayVn())}
              className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
            >
              Hôm nay
            </button>

            <div className="flex rounded-md border bg-secondary/40 p-0.5">
              {([7, 14, 30] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDays(option)}
                  className={cn(
                    "rounded px-3 py-1.5 text-sm font-medium transition-colors",
                    days === option
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {option} ngày
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
              aria-label="Lọc theo khu vực"
            >
              <option value="ALL">Tất cả khu vực</option>
              {(data?.zones ?? []).map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>

            <select
              value={roomTypeId}
              onChange={(e) => setRoomTypeId(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
              aria-label="Lọc theo hạng phòng"
            >
              <option value="ALL">Tất cả hạng phòng</option>
              {(data?.roomTypes ?? []).map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={fetchCalendar}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60"
            >
              <RefreshCw
                className={cn("h-4 w-4", loading && "animate-spin")}
              />
              Làm mới
            </button>
          </div>
        </section>

        {/* Chú thích màu sắc */}
        <section className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border bg-card/60 px-3 py-2 text-xs text-muted-foreground print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-foreground">Đặt phòng:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded bg-blue-600" />
              Booking.com
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded bg-sky-600" />
              Agoda
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded bg-emerald-600" />
              Trực tiếp / Khách lẻ / Facebook
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded bg-orange-500" />
              Đang ở
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded bg-slate-400" />
              Đã trả phòng
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-foreground">Buồng phòng:</span>
            {(
              Object.keys(HOUSEKEEPING_LABELS) as Array<
                keyof typeof HOUSEKEEPING_LABELS
              >
            ).map((status) => (
              <span key={status} className="inline-flex items-center gap-1.5">
                <span
                  className={cn(
                    "h-2.5 w-2.5 rounded-full",
                    HOUSEKEEPING_DOT_COLORS[status]
                  )}
                />
                {HOUSEKEEPING_LABELS[status]}
              </span>
            ))}
          </div>
        </section>

        {/* Thông báo kết quả đồng bộ / lỗi */}
        {syncNotice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 print:hidden">
            {syncNotice}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 print:hidden">
            {error}
          </div>
        )}

        {/* Bảng lưới Timeline / Tape Chart */}
        <section className="overflow-hidden rounded-lg border bg-card shadow-sm print:hidden">
          {loading && !data ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              Đang tải dữ liệu lịch phòng...
            </div>
          ) : !data || data.rooms.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              Không tìm thấy phòng phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div style={{ width: `${totalGridWidth}px` }}>
                {/* Header ngày */}
                <div className="sticky top-0 z-20 flex border-b bg-secondary/70">
                  <div
                    style={{ width: `${stickyWidth}px` }}
                    className="sticky left-0 z-30 flex shrink-0 items-center border-r bg-secondary px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-foreground"
                  >
                    Phòng ({data.rooms.length})
                  </div>
                  {dateList.map((dateStr) => {
                    const isToday = dateStr === data.todayStr;
                    const displayDate = formatDate(
                      new Date(`${dateStr}T12:00:00+07:00`)
                    );
                    return (
                      <div
                        key={dateStr}
                        style={{ width: `${colWidth}px` }}
                        className={cn(
                          "shrink-0 border-r px-1 py-2 text-center text-xs",
                          isToday
                            ? "bg-primary/15 font-bold text-primary"
                            : "text-muted-foreground"
                        )}
                      >
                        <div>{getWeekdayLabel(dateStr)}</div>
                        <div className="mt-0.5 text-[11px] font-medium">
                          {days === 30 ? displayDate.slice(0, 5) : displayDate}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Các dòng phòng */}
                <div className="divide-y">
                  {data.rooms.map((room) => {
                    const roomBookings = bookingsByRoom.get(room.id) ?? [];
                    return (
                      <div
                        key={room.id}
                        className="relative flex h-14 items-stretch"
                      >
                        {/* Cột phòng cố định bên trái */}
                        <div
                          style={{ width: `${stickyWidth}px` }}
                          className="sticky left-0 z-10 flex shrink-0 items-center justify-between border-r bg-card px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                title={
                                  HOUSEKEEPING_LABELS[room.housekeepingStatus]
                                }
                                className={cn(
                                  "h-2.5 w-2.5 shrink-0 rounded-full",
                                  HOUSEKEEPING_DOT_COLORS[
                                    room.housekeepingStatus
                                  ]
                                )}
                              />
                              <span className="font-bold text-foreground">
                                {room.roomNumber}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-muted-foreground">
                              {room.roomType.name} • {room.zone}
                            </div>
                          </div>
                        </div>

                        {/* Các ô ngày trống có thể nhấn để tạo đơn nhanh */}
                        <div className="relative flex flex-1">
                          {dateList.map((dateStr) => {
                            const isToday = dateStr === data.todayStr;
                            return (
                              <button
                                key={dateStr}
                                type="button"
                                style={{ width: `${colWidth}px` }}
                                onClick={() => openQuickCreate(room, dateStr)}
                                title={`Tạo đặt phòng ${room.roomNumber} từ ${formatDate(
                                  new Date(`${dateStr}T12:00:00+07:00`)
                                )}`}
                                className={cn(
                                  "shrink-0 border-r transition-colors hover:bg-primary/10",
                                  isToday && "bg-primary/5"
                                )}
                              />
                            );
                          })}

                          {/* Các thanh đặt phòng (Booking Bars) */}
                          {roomBookings.map((booking) => {
                            const inStr = toVnDateStr(booking.checkIn);
                            const outStr = toVnDateStr(booking.checkOut);
                            const startOffset = diffDaysStr(startDate, inStr);
                            const endOffset = diffDaysStr(startDate, outStr);

                            const clampedStart = Math.max(0, startOffset);
                            const clampedEnd = Math.min(days, endOffset);
                            const span = clampedEnd - clampedStart;
                            if (span <= 0) return null;

                            const leftPx = clampedStart * colWidth + 2;
                            const widthPx = span * colWidth - 4;

                            return (
                              <button
                                key={booking.id}
                                type="button"
                                onClick={() => setSelectedBooking(booking)}
                                style={{
                                  left: `${leftPx}px`,
                                  width: `${Math.max(widthPx, 28)}px`,
                                }}
                                title={`${booking.guest.fullName} • ${
                                  BOOKING_SOURCE_LABELS[booking.source]
                                } (${formatDate(booking.checkIn)} → ${formatDate(
                                  booking.checkOut
                                )})`}
                                className={cn(
                                  "absolute bottom-2 top-2 z-10 flex flex-col justify-center overflow-hidden rounded-md border px-2 text-left text-xs shadow-sm transition-all",
                                  getBookingBarClasses(
                                    booking.status,
                                    booking.source
                                  )
                                )}
                              >
                                <span className="truncate font-semibold leading-tight">
                                  {booking.guest.fullName}
                                </span>
                                <span className="truncate text-[10px] opacity-90 leading-tight">
                                  {BOOKING_SOURCE_LABELS[booking.source]}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
        </>
        )}
      </main>

      {/* Modal tạo đơn đặt phòng nhanh */}
      <QuickBookingModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        rooms={data?.rooms ?? []}
        initialRoomId={createRoomId}
        initialCheckInDate={createCheckInDate}
        onCreated={() => {
          fetchCalendar();
        }}
      />

      {/* Drawer chi tiết đặt phòng */}
      <BookingDetailDrawer
        booking={selectedBooking}
        rooms={data?.rooms ?? []}
        onClose={() => setSelectedBooking(null)}
        onUpdated={(updated) => setSelectedBooking(updated)}
        onRefreshCalendar={fetchCalendar}
      />
    </div>
    </AppShell>
  );
}
