"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import type { BookingSource, PaymentMethod } from "@prisma/client";
import type { BookingDTO, RoomDTO } from "@/types/calendar";
import {
  BOOKING_SOURCE_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/constants";
import { formatCurrency } from "@/lib/format";
import { DateRangePickerCalendar } from "@/components/calendar/DateRangePickerCalendar";

interface QuickBookingModalProps {
  open: boolean;
  onClose: () => void;
  rooms: RoomDTO[];
  initialRoomId: string;
  initialCheckInDate: string;
  onCreated: (booking: BookingDTO) => void;
}

function addDaysStr(dateStr: string, offset: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

function diffNights(checkInStr: string, checkOutStr: string): number {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(checkInStr) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(checkOutStr)
  ) {
    return 0;
  }
  const [iy, im, id] = checkInStr.split("-").map(Number);
  const [oy, om, od] = checkOutStr.split("-").map(Number);
  return Math.round(
    (Date.UTC(oy, om - 1, od) - Date.UTC(iy, im - 1, id)) / (1000 * 60 * 60 * 24)
  );
}

function computeSuggestedNightlyRate(
  room: RoomDTO | null | undefined,
  checkInStr: string,
  nights: number
): { rate: number; weekendNights: number } {
  if (!room) return { rate: 650000, weekendNights: 0 };
  const base = room.roomType.basePrice;
  const weekend = room.roomType.weekendPrice;
  if (!weekend || weekend <= 0 || nights <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(checkInStr)) {
    return { rate: base, weekendNights: 0 };
  }
  let weekendNights = 0;
  let total = 0;
  for (let i = 0; i < nights; i += 1) {
    const dStr = addDaysStr(checkInStr, i);
    const [y, m, d] = dStr.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=CN, 5=T6, 6=T7
    const isWeekend = dow === 0 || dow === 5 || dow === 6;
    if (isWeekend) {
      weekendNights += 1;
      total += weekend;
    } else {
      total += base;
    }
  }
  return { rate: Math.round(total / nights), weekendNights };
}

export function QuickBookingModal({
  open,
  onClose,
  rooms,
  initialRoomId,
  initialCheckInDate,
  onCreated,
}: QuickBookingModalProps) {
  const [roomId, setRoomId] = useState(initialRoomId);
  const [checkInDate, setCheckInDate] = useState(initialCheckInDate);
  const [checkOutDate, setCheckOutDate] = useState(addDaysStr(initialCheckInDate, 1));
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestIdNumber, setGuestIdNumber] = useState("");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [roomPrice, setRoomPrice] = useState(0);
  const [source, setSource] = useState<BookingSource>("DIRECT");
  const [checkInNow, setCheckInNow] = useState(false);
  const [initialPaymentAmount, setInitialPaymentAmount] = useState(0);
  const [initialPaymentMethod, setInitialPaymentMethod] =
    useState<PaymentMethod>("CASH");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availableRooms, setAvailableRooms] = useState<RoomDTO[]>([]);
  const [occupiedCount, setOccupiedCount] = useState(0);
  const [maintenanceCount, setMaintenanceCount] = useState(0);
  const [totalRoomsCount, setTotalRoomsCount] = useState(rooms.length);
  const [checkingRooms, setCheckingRooms] = useState(false);
  const [guestSuggestions, setGuestSuggestions] = useState<
    Array<{
      id: string;
      fullName: string;
      phone: string | null;
      idNumber: string | null;
      _count: { bookings: number };
    }>
  >([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const handleGuestLookup = async (query: string) => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setGuestSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    try {
      const res = await fetch(`/api/guests?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) return;
      const data = await res.json();
      setGuestSuggestions(data.guests ?? []);
      setShowSuggestions((data.guests ?? []).length > 0);
    } catch {
      // Bỏ qua lỗi mạng khi gợi ý nhanh
    }
  };

  useEffect(() => {
    if (!open) return;
    const selectedRoom =
      rooms.find((r) => r.id === initialRoomId) ?? rooms[0] ?? null;
    const initOut = addDaysStr(initialCheckInDate, 1);
    setRoomId(selectedRoom?.id ?? "");
    setCheckInDate(initialCheckInDate);
    setCheckOutDate(initOut);
    setGuestName("");
    setGuestPhone("");
    setGuestIdNumber("");
    setAdults(2);
    setChildren(0);
    setRoomPrice(
      computeSuggestedNightlyRate(selectedRoom, initialCheckInDate, 1).rate
    );
    setSource("DIRECT");
    setCheckInNow(false);
    setInitialPaymentAmount(0);
    setInitialPaymentMethod("CASH");
    setNotes("");
    setError(null);
    setAvailableRooms(rooms);
    setOccupiedCount(0);
    setMaintenanceCount(0);
    setTotalRoomsCount(rooms.length);
    setGuestSuggestions([]);
    setShowSuggestions(false);
  }, [open, initialRoomId, initialCheckInDate, rooms]);

  const nights = useMemo(
    () => diffNights(checkInDate, checkOutDate),
    [checkInDate, checkOutDate]
  );

  // Tự động tải chỉ những phòng đang trống theo khoảng ngày nhân viên đã chọn
  useEffect(() => {
    if (!open) return;
    if (nights <= 0) {
      setAvailableRooms([]);
      setOccupiedCount(0);
      setRoomId("");
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const loadAvailableRooms = async () => {
      setCheckingRooms(true);
      try {
        const qs = new URLSearchParams({
          checkIn: checkInDate,
          checkOut: checkOutDate,
        });
        const res = await fetch(`/api/rooms/available?${qs.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          rooms: RoomDTO[];
          totalRooms: number;
          occupiedCount: number;
          maintenanceCount?: number;
        };
        if (cancelled) return;

        const nextRooms = data.rooms ?? [];
        setAvailableRooms(nextRooms);
        setTotalRoomsCount(data.totalRooms ?? rooms.length);
        setOccupiedCount(data.occupiedCount ?? 0);
        setMaintenanceCount(data.maintenanceCount ?? 0);

        setRoomId((currentId) => {
          const stillAvailable = nextRooms.find((r) => r.id === currentId);
          if (stillAvailable) {
            setRoomPrice(
              computeSuggestedNightlyRate(stillAvailable, checkInDate, nights).rate
            );
            return currentId;
          }

          const preferred = nextRooms.find((r) => r.id === initialRoomId);
          const fallback = preferred ?? nextRooms[0] ?? null;
          if (fallback) {
            setRoomPrice(
              computeSuggestedNightlyRate(fallback, checkInDate, nights).rate
            );
            return fallback.id;
          }
          return "";
        });
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError("Không thể kiểm tra phòng trống. Vui lòng thử lại.");
        }
      } finally {
        if (!cancelled) setCheckingRooms(false);
      }
    };

    loadAvailableRooms();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, checkInDate, checkOutDate, nights, initialRoomId, rooms.length]);

  const handleRoomChange = (nextRoomId: string) => {
    setRoomId(nextRoomId);
    const room = availableRooms.find((r) => r.id === nextRoomId);
    if (room) {
      setRoomPrice(computeSuggestedNightlyRate(room, checkInDate, nights).rate);
    }
  };

  const selectedRoomObj = useMemo(
    () => availableRooms.find((r) => r.id === roomId) ?? null,
    [availableRooms, roomId]
  );

  const weekendPricingHint = useMemo(
    () => computeSuggestedNightlyRate(selectedRoomObj, checkInDate, nights),
    [selectedRoomObj, checkInDate, nights]
  );

  const estimatedTotal = nights > 0 ? nights * roomPrice : 0;

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (nights <= 0) {
      setError("Ngày trả phòng phải sau ngày nhận phòng.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId,
          guestName,
          guestPhone: guestPhone || null,
          guestIdNumber: guestIdNumber || null,
          checkInDate,
          checkOutDate,
          adults,
          children,
          roomPrice,
          source,
          status: checkInNow ? "CHECKED_IN" : "CONFIRMED",
          notes: notes || null,
          initialPaymentAmount,
          initialPaymentMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tạo đơn đặt phòng.");
        return;
      }
      onCreated(data as BookingDTO);
      onClose();
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-booking-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border bg-card text-card-foreground shadow-xl">
        <div className="sticky top-0 flex items-center justify-between border-b bg-card px-5 py-4">
          <div>
            <h2 id="quick-booking-title" className="text-lg font-semibold">
              Tạo đơn đặt phòng nhanh
            </h2>
            <p className="text-xs text-muted-foreground">
              Hệ thống tự động kiểm tra trùng lịch trước khi lưu.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium">
              1. Chọn ngày nhận &amp; trả phòng trên lịch
            </label>
            <DateRangePickerCalendar
              checkInDate={checkInDate}
              checkOutDate={checkOutDate}
              onChange={(nextIn, nextOut) => {
                setCheckInDate(nextIn);
                setCheckOutDate(nextOut);
                setError(null);
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label className="text-sm font-medium">
                  2. Chọn phòng trống
                </label>
                {nights > 0 && !checkingRooms && (
                  <span className="text-[11px] font-medium text-emerald-700">
                    Còn {availableRooms.length}/{totalRoomsCount} phòng trống
                    {occupiedCount > 0 ? ` • ${occupiedCount} đã đặt` : ""}
                    {maintenanceCount > 0 ? ` • ${maintenanceCount} bảo trì` : ""}
                  </span>
                )}
              </div>
              {nights <= 0 ? (
                <div className="rounded-md border border-dashed bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  Vui lòng chọn ngày trả phòng để xem danh sách phòng trống.
                </div>
              ) : checkingRooms ? (
                <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang kiểm tra phòng trống...
                </div>
              ) : availableRooms.length === 0 ? (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  Không còn phòng trống trong khoảng ngày này. Vui lòng chọn ngày khác.
                </div>
              ) : (
                <select
                  value={roomId}
                  onChange={(e) => handleRoomChange(e.target.value)}
                  required
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {availableRooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.roomNumber} — {room.roomType.name} ({room.zone})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">Nguồn đặt phòng</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as BookingSource)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {Object.entries(BOOKING_SOURCE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="relative space-y-1 sm:col-span-2">
              <label className="text-sm font-medium">
                Họ tên khách lưu trú <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => {
                  setGuestName(e.target.value);
                  handleGuestLookup(e.target.value);
                }}
                onFocus={() => {
                  if (guestSuggestions.length > 0) setShowSuggestions(true);
                }}
                onBlur={() => {
                  setTimeout(() => setShowSuggestions(false), 180);
                }}
                placeholder="VD: Nguyễn Văn An (gõ tên/SĐT để tìm khách quen)"
                required
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              {showSuggestions && guestSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-md border bg-card shadow-lg">
                  {guestSuggestions.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onMouseDown={() => {
                        setGuestName(g.fullName);
                        setGuestPhone(g.phone ?? "");
                        setGuestIdNumber(g.idNumber ?? "");
                        setShowSuggestions(false);
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-muted"
                    >
                      <div>
                        <div className="font-semibold text-foreground">
                          {g.fullName}
                        </div>
                        <div className="text-muted-foreground">
                          {g.phone ?? "Chưa có SĐT"}
                          {g.idNumber ? ` • CCCD: ${g.idNumber}` : ""}
                        </div>
                      </div>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                        Khách quen ({g._count.bookings} đơn)
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">Số điện thoại</label>
              <input
                type="tel"
                value={guestPhone}
                onChange={(e) => {
                  setGuestPhone(e.target.value);
                  handleGuestLookup(e.target.value);
                }}
                placeholder="VD: 0905123456"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">CCCD / Hộ chiếu</label>
              <input
                type="text"
                value={guestIdNumber}
                onChange={(e) => setGuestIdNumber(e.target.value)}
                placeholder="Tùy chọn"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Người lớn</label>
              <input
                type="number"
                min={1}
                max={20}
                value={adults}
                onChange={(e) => setAdults(Number(e.target.value))}
                required
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Trẻ em</label>
              <input
                type="number"
                min={0}
                max={20}
                value={children}
                onChange={(e) => setChildren(Number(e.target.value))}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Giá/đêm (₫)</label>
              <input
                type="number"
                min={0}
                step={10000}
                value={roomPrice}
                onChange={(e) => setRoomPrice(Number(e.target.value))}
                required
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          {weekendPricingHint.weekendNights > 0 && (
            <p className="-mt-2 text-xs text-primary">
              Gồm {weekendPricingHint.weekendNights} đêm cuối tuần (T6–CN) — đơn
              giá gợi ý đã tự tính theo bảng giá cuối tuần.
            </p>
          )}

          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border bg-orange-50/60 px-3 py-2.5 text-sm">
            <span className="flex items-center gap-2 font-medium text-orange-900">
              <input
                type="checkbox"
                checked={checkInNow}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setCheckInNow(checked);
                  if (checked && initialPaymentAmount === 0 && estimatedTotal > 0) {
                    setInitialPaymentAmount(estimatedTotal);
                  }
                }}
                className="h-4 w-4 accent-orange-600"
              />
              Khách nhận phòng ngay tại quầy (Đang ở)
            </span>
            {estimatedTotal > 0 && (
              <button
                type="button"
                onClick={() => setInitialPaymentAmount(estimatedTotal)}
                className="shrink-0 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                Thu đủ {formatCurrency(estimatedTotal)}
              </button>
            )}
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-sm font-medium">
                {checkInNow
                  ? "Tiền thu khi nhận phòng (₫)"
                  : "Tiền cọc ban đầu (₫)"}
              </label>
              <input
                type="number"
                min={0}
                step={10000}
                value={initialPaymentAmount}
                onChange={(e) => setInitialPaymentAmount(Number(e.target.value))}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Hình thức cọc</label>
              <select
                value={initialPaymentMethod}
                onChange={(e) =>
                  setInitialPaymentMethod(e.target.value as PaymentMethod)
                }
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium">Ghi chú</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Yêu cầu đặc biệt, giờ dự kiến đến..."
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg bg-secondary/70 px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              Tạm tính ({nights > 0 ? `${nights} đêm` : "chưa hợp lệ"})
            </span>
            <span className="text-base font-bold text-primary">
              {formatCurrency(estimatedTotal)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting || checkingRooms || nights <= 0 || availableRooms.length === 0 || !roomId}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {submitting ? "Đang lưu..." : "Xác nhận đặt phòng"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
