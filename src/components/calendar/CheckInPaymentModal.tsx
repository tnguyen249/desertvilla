"use client";

import { useEffect, useState } from "react";
import { AlertCircle, LogIn, Wallet, X } from "lucide-react";
import type { PaymentMethod } from "@prisma/client";
import type { BookingDTO } from "@/types/calendar";
import { PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate } from "@/lib/format";

interface CheckInPaymentModalProps {
  booking: BookingDTO | null;
  onClose: () => void;
  onSuccess: (updated: BookingDTO, message: string) => void;
}

export function CheckInPaymentModal({
  booking,
  onClose,
  onSuccess,
}: CheckInPaymentModalProps) {
  const [collectNow, setCollectNow] = useState(true);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [note, setNote] = useState("Thanh toán khi nhận phòng");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!booking) return;
    const remaining = Math.max(0, booking.totalAmount - booking.paidAmount);
    setCollectNow(remaining > 0);
    setAmount(remaining);
    setMethod(
      booking.source === "BOOKING_COM" || booking.source === "AGODA"
        ? "BANK_TRANSFER"
        : "CASH"
    );
    setNote("Thanh toán khi nhận phòng");
    setError(null);
  }, [booking]);

  if (!booking) return null;

  const remaining = Math.max(0, booking.totalAmount - booking.paidAmount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (collectNow && amount <= 0) {
      setError("Vui lòng nhập số tiền thu lớn hơn 0 hoặc bỏ chọn Thu tiền ngay.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = { status: "CHECKED_IN" };
      if (collectNow && amount > 0) {
        payload.checkInPayment = {
          amount,
          method,
          note: note.trim() || "Thanh toán khi nhận phòng",
        };
      }

      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể xác nhận nhận phòng.");
        return;
      }

      const updated = json as BookingDTO;
      const msg =
        collectNow && amount > 0
          ? `Khách ${updated.guest.fullName} đã nhận phòng ${updated.room.roomNumber} và thanh toán ${formatCurrency(amount)} (${PAYMENT_METHOD_LABELS[method]}).`
          : `Khách ${updated.guest.fullName} đã nhận phòng ${updated.room.roomNumber} (chưa thu thêm tiền).`;
      onSuccess(updated, msg);
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-payment-title"
    >
      <div className="w-full max-w-md rounded-xl border bg-card p-5 text-card-foreground shadow-2xl">
        <div className="flex items-start justify-between gap-2 border-b pb-3">
          <div>
            <h2
              id="checkin-payment-title"
              className="flex items-center gap-2 text-base font-bold"
            >
              <LogIn className="h-4 w-4 text-orange-600" />
              Nhận phòng &amp; Thu tiền — Phòng {booking.room.roomNumber}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {booking.guest.fullName} • {booking.bookingCode} •{" "}
              {formatDate(booking.checkIn)} → {formatDate(booking.checkOut)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-lg border bg-secondary/40 p-3 text-xs">
            <div>
              <div className="text-muted-foreground">Tổng tiền</div>
              <div className="mt-0.5 font-semibold">
                {formatCurrency(booking.totalAmount)}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Đã thu trước</div>
              <div className="mt-0.5 font-semibold text-emerald-700">
                {formatCurrency(booking.paidAmount)}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Còn phải thu</div>
              <div className="mt-0.5 font-bold text-rose-600">
                {formatCurrency(remaining)}
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-background px-3 py-2.5 text-sm font-medium">
            <input
              type="checkbox"
              checked={collectNow}
              onChange={(e) => setCollectNow(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            <Wallet className="h-4 w-4 text-emerald-600" />
            <span>Thu tiền phòng ngay khi nhận phòng</span>
          </label>

          {collectNow ? (
            <div className="space-y-3 rounded-lg border bg-emerald-50/40 p-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">
                  Số tiền thu lần này (VNĐ)
                </label>
                <input
                  type="number"
                  min={1}
                  step={10000}
                  required
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  className="min-h-[42px] w-full rounded-md border bg-background px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">
                  Phương thức thanh toán
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="min-h-[42px] w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map(
                    (m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Ghi chú giao dịch</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Thanh toán khi nhận phòng"
                  className="min-h-[40px] w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : (
            remaining > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Phòng vẫn còn dư nợ <strong>{formatCurrency(remaining)}</strong>{" "}
                  và sẽ được cảnh báo trong mục{" "}
                  <strong>Công nợ chưa thu đủ</strong> trên báo cáo chốt 17:00.
                </span>
              </div>
            )
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-md border px-3.5 py-2 text-sm font-medium hover:bg-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {submitting
                ? "Đang xác nhận..."
                : collectNow && amount > 0
                  ? `Nhận phòng & Thu ${formatCurrency(amount)}`
                  : "Xác nhận nhận phòng"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
