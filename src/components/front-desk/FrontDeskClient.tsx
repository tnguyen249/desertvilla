"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ClipboardCheck,
  Download,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import type { BookingDTO, RoomDTO } from "@/types/calendar";
import {
  BOOKING_SOURCE_LABELS,
  BOOKING_STATUS_BADGE_CLASSES,
  BOOKING_STATUS_LABELS,
} from "@/lib/constants";
import { formatInTimeZone } from "date-fns-tz";
import { APP_TIMEZONE, formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";
import { BookingDetailDrawer } from "@/components/calendar/BookingDetailDrawer";
import { CheckInPaymentModal } from "@/components/calendar/CheckInPaymentModal";
import { OverbookingAlertBell } from "@/components/ota/OverbookingAlertBell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

type FrontDeskTab = "arrivals" | "departures" | "inhouse" | "search";

interface FrontDeskData {
  todayStr: string;
  arrivalsToday: BookingDTO[];
  departuresToday: BookingDTO[];
  inHouse: BookingDTO[];
  rooms: RoomDTO[];
  searchResults: BookingDTO[];
}

export function FrontDeskClient() {
  const [tab, setTab] = useState<FrontDeskTab>("arrivals");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<FrontDeskData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<BookingDTO | null>(null);
  const [checkInBooking, setCheckInBooking] = useState<BookingDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async (searchText = "") => {
    setLoading(true);
    setError(null);
    try {
      const qs = searchText.trim()
        ? `?q=${encodeURIComponent(searchText.trim())}`
        : "";
      const res = await fetch(`/api/front-desk${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể tải dữ liệu lễ tân.");
        return;
      }
      setData(json as FrontDeskData);
    } catch {
      setError(
        "Không thể kết nối cơ sở dữ liệu. Vui lòng kiểm tra cấu hình Supabase."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(query);
  }, [loadData, query]);

  const handleQuickStatus = async (
    booking: BookingDTO,
    nextStatus: "CHECKED_IN" | "CHECKED_OUT",
    msg: string
  ) => {
    setBusyId(booking.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể cập nhật trạng thái đơn.");
        return;
      }
      setNotice(msg);
      await loadData(query);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setBusyId(null);
    }
  };

  const isOverdueCheckout = (booking: BookingDTO) => {
    if (!data?.todayStr || booking.status !== "CHECKED_IN") return false;
    const outStr = formatInTimeZone(
      new Date(booking.checkOut),
      APP_TIMEZONE,
      "yyyy-MM-dd"
    );
    return outStr < data.todayStr;
  };

  const overdueInHouseCount = data
    ? data.inHouse.filter((b) => isOverdueCheckout(b)).length
    : 0;

  const currentList: BookingDTO[] = !data
    ? []
    : tab === "arrivals"
      ? data.arrivalsToday
      : tab === "departures"
        ? data.departuresToday
        : tab === "inhouse"
          ? data.inHouse
          : data.searchResults;

  return (
    <AppShell>
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <ClipboardCheck className="h-5 w-5 text-primary" />
              Lễ tân trong ngày
            </h1>
            <p className="text-xs text-muted-foreground">
              Theo dõi khách đến, khách đi, đang lưu trú và tra cứu nhanh
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/exports/guests-stay"
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium hover:bg-muted sm:text-sm"
              title="Xuất bảng kê lưu trú phục vụ khai báo tạm trú"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Bảng kê lưu trú</span>
            </a>
            <OverbookingAlertBell />
            <button
              type="button"
              onClick={() => loadData(query)}
              disabled={loading}
              className="rounded-md border p-2 hover:bg-muted disabled:opacity-60"
              aria-label="Làm mới"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
            <UserSessionBar compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-5">
        {/* Thanh tìm kiếm nhanh */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim()) setTab("search");
            }}
            placeholder="Tìm nhanh theo tên khách, số điện thoại, CCCD, mã đặt phòng hoặc số phòng..."
            className="w-full rounded-xl border bg-card py-2.5 pl-9 pr-4 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        {/* Thẻ KPI + Tab chuyển nhanh */}
        <section className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setTab("arrivals")}
            className={cn(
              "rounded-xl border bg-card p-3 text-left transition-all",
              tab === "arrivals"
                ? "border-primary ring-2 ring-primary/20"
                : "hover:bg-secondary/40"
            )}
          >
            <div className="text-xs font-medium text-muted-foreground">
              Khách đến hôm nay
            </div>
            <div className="mt-1 text-2xl font-bold text-blue-700">
              {data?.arrivalsToday.length ?? 0}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("departures")}
            className={cn(
              "rounded-xl border bg-card p-3 text-left transition-all",
              tab === "departures"
                ? "border-primary ring-2 ring-primary/20"
                : "hover:bg-secondary/40"
            )}
          >
            <div className="text-xs font-medium text-muted-foreground">
              Khách đi hôm nay
            </div>
            <div className="mt-1 text-2xl font-bold text-orange-600">
              {data?.departuresToday.length ?? 0}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("inhouse")}
            className={cn(
              "rounded-xl border bg-card p-3 text-left transition-all",
              tab === "inhouse"
                ? "border-primary ring-2 ring-primary/20"
                : "hover:bg-secondary/40"
            )}
          >
            <div className="text-xs font-medium text-muted-foreground">
              Đang lưu trú
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">
              {data?.inHouse.length ?? 0}
            </div>
            {overdueInHouseCount > 0 && (
              <div className="mt-0.5 text-[11px] font-medium text-rose-600">
                {overdueInHouseCount} đơn quá hạn trả phòng
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab("search")}
            className={cn(
              "hidden rounded-xl border bg-card p-3 text-left transition-all sm:block",
              tab === "search"
                ? "border-primary ring-2 ring-primary/20"
                : "hover:bg-secondary/40"
            )}
          >
            <div className="text-xs font-medium text-muted-foreground">
              Kết quả tìm kiếm
            </div>
            <div className="mt-1 text-2xl font-bold text-foreground">
              {data?.searchResults.length ?? 0}
            </div>
          </button>
        </section>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {notice}
          </div>
        )}

        {/* Danh sách đơn */}
        <section className="space-y-3">
          {loading && !data ? (
            <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
              Đang tải danh sách...
            </div>
          ) : currentList.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
              {tab === "search" && !query.trim()
                ? "Nhập từ khóa ở ô phía trên để tìm kiếm nhanh đơn đặt phòng."
                : "Không có đơn đặt phòng nào trong mục này."}
            </div>
          ) : (
            currentList.map((booking) => {
              const remaining = Math.max(
                0,
                booking.totalAmount - booking.paidAmount
              );
              return (
                <div
                  key={booking.id}
                  className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedBooking(booking)}
                    className="space-y-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-foreground">
                        Phòng {booking.room.roomNumber}
                      </span>
                      <span className="text-sm font-semibold text-primary">
                        {booking.guest.fullName}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          BOOKING_STATUS_BADGE_CLASSES[booking.status]
                        )}
                      >
                        {BOOKING_STATUS_LABELS[booking.status]}
                      </span>
                      {isOverdueCheckout(booking) && (
                        <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          Quá hạn trả phòng
                        </span>
                      )}
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground">
                        {BOOKING_SOURCE_LABELS[booking.source]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{booking.bookingCode}</span>
                      <span>
                        {formatDate(booking.checkIn)} →{" "}
                        {formatDate(booking.checkOut)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {booking.adults} NL
                        {booking.children > 0 ? `, ${booking.children} TE` : ""}
                      </span>
                      {booking.guest.phone && <span>{booking.guest.phone}</span>}
                    </div>
                    <div className="text-xs">
                      <span className="text-muted-foreground">Tổng: </span>
                      <span className="font-semibold">
                        {formatCurrency(booking.totalAmount)}
                      </span>
                      <span className="mx-1.5 text-muted-foreground">•</span>
                      <span className="text-muted-foreground">Còn lại: </span>
                      <span
                        className={cn(
                          "font-semibold",
                          remaining > 0 ? "text-rose-600" : "text-emerald-700"
                        )}
                      >
                        {formatCurrency(remaining)}
                      </span>
                    </div>
                  </button>

                  <div className="flex flex-wrap gap-2">
                    {booking.status === "CONFIRMED" && (
                      <button
                        type="button"
                        disabled={busyId === booking.id}
                        onClick={() => {
                          if (remaining > 0) {
                            setCheckInBooking(booking);
                          } else {
                            handleQuickStatus(
                              booking,
                              "CHECKED_IN",
                              `Khách ${booking.guest.fullName} đã nhận phòng ${booking.room.roomNumber}.`
                            );
                          }
                        }}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
                      >
                        <LogIn className="h-4 w-4" />
                        {remaining > 0 ? "Nhận phòng & Thu tiền" : "Nhận phòng"}
                      </button>
                    )}
                    {booking.status === "CHECKED_IN" && (
                      <button
                        type="button"
                        disabled={busyId === booking.id}
                        onClick={() =>
                          handleQuickStatus(
                            booking,
                            "CHECKED_OUT",
                            `Đã trả phòng ${booking.room.roomNumber} (tự chuyển Chưa dọn).`
                          )
                        }
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        <LogOut className="h-4 w-4" />
                        Trả phòng
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedBooking(booking)}
                      className="inline-flex min-h-10 items-center rounded-lg border px-3.5 py-2 text-xs font-medium hover:bg-muted"
                    >
                      Chi tiết
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>
      </main>

      <BookingDetailDrawer
        booking={selectedBooking}
        rooms={data?.rooms ?? []}
        onClose={() => setSelectedBooking(null)}
        onUpdated={(updated) => setSelectedBooking(updated)}
        onRefreshCalendar={() => loadData(query)}
      />

      <CheckInPaymentModal
        booking={checkInBooking}
        onClose={() => setCheckInBooking(null)}
        onSuccess={async (_updated, msg) => {
          setCheckInBooking(null);
          setNotice(msg);
          await loadData(query);
        }}
      />
    </AppShell>
  );
}
