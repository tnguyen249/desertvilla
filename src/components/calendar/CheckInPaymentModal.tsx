"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Camera,
  IdCard,
  LogIn,
  QrCode,
  Wallet,
  X,
} from "lucide-react";
import type { PaymentMethod } from "@prisma/client";
import type { BookingDTO } from "@/types/calendar";
import { PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate } from "@/lib/format";
import { buildVietQrUrl, getVietQrConfig } from "@/lib/vietqr";

interface CheckInPaymentModalProps {
  booking: BookingDTO | null;
  onClose: () => void;
  onSuccess: (updated: BookingDTO, message: string) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
    reader.readAsDataURL(file);
  });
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
  const [idNumber, setIdNumber] = useState("");
  const [idImageUrl, setIdImageUrl] = useState<string | null>(null);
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
    setIdNumber(booking.guest.idNumber ?? "");
    setIdImageUrl(booking.guest.idImageUrl ?? null);
    setError(null);
  }, [booking]);

  if (!booking) return null;

  const remaining = Math.max(0, booking.totalAmount - booking.paidAmount);
  const vietQrCfg = getVietQrConfig();
  const vietQrUrl =
    collectNow && method === "BANK_TRANSFER" && amount > 0
      ? buildVietQrUrl({
          amount,
          bookingCode: booking.bookingCode,
          roomNumber: booking.room.roomNumber,
        })
      : null;

  const handleIdImageChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setError("Ảnh giấy tờ quá lớn (tối đa 2,5MB). Vui lòng chụp lại nhỏ hơn.");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setIdImageUrl(dataUrl);
      setError(null);
    } catch {
      setError("Không thể đọc ảnh giấy tờ. Vui lòng thử lại.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!idNumber.trim() && !idImageUrl) {
      setError(
        "Bắt buộc nhập số CCCD/Hộ chiếu hoặc chụp ảnh giấy tờ tùy thân trước khi nhận phòng."
      );
      return;
    }

    if (collectNow && amount <= 0) {
      setError("Vui lòng nhập số tiền thu lớn hơn 0 hoặc bỏ chọn Thu tiền ngay.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        status: "CHECKED_IN",
        guest: {
          fullName: booking.guest.fullName,
          phone: booking.guest.phone,
          email: booking.guest.email,
          idNumber: idNumber.trim() || null,
          idImageUrl: idImageUrl || null,
          nationality: booking.guest.nationality || "Việt Nam",
          notes: booking.guest.notes,
        },
      };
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
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border bg-card p-5 text-card-foreground shadow-2xl">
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

          {/* Bằng chứng giấy tờ tùy thân (bắt buộc trước khi nhận phòng) */}
          <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
              <IdCard className="h-4 w-4" />
              Giấy tờ tùy thân (Bắt buộc)
            </div>
            <input
              type="text"
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              placeholder="Số CCCD / Hộ chiếu"
              className="min-h-[40px] w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted">
                <Camera className="h-3.5 w-3.5" />
                {idImageUrl ? "Chụp / đổi ảnh CCCD" : "Chụp ảnh CCCD / Hộ chiếu"}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleIdImageChange}
                  className="hidden"
                />
              </label>
              {idImageUrl && (
                <button
                  type="button"
                  onClick={() => setIdImageUrl(null)}
                  className="text-xs text-rose-600 hover:underline"
                >
                  Xóa ảnh
                </button>
              )}
            </div>
            {idImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={idImageUrl}
                alt="Ảnh giấy tờ tùy thân"
                className="h-24 w-auto rounded-md border object-cover"
              />
            )}
          </div>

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
                  step={1}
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

              {method === "BANK_TRANSFER" && amount > 0 && (
                <div className="rounded-lg border bg-background p-3 text-center">
                  <div className="mb-1.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-primary">
                    <QrCode className="h-3.5 w-3.5" />
                    Mã VietQR động (chảy thẳng tài khoản chủ)
                  </div>
                  {vietQrUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={vietQrUrl}
                        alt={`VietQR P${booking.room.roomNumber} ${booking.bookingCode}`}
                        className="mx-auto h-44 w-44 rounded-md border bg-white object-contain p-1"
                      />
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        Nội dung: <strong>DV P{booking.room.roomNumber} {booking.bookingCode}</strong>
                        <br />
                        STK: {vietQrCfg.accountNo} • {vietQrCfg.accountName}
                      </p>
                    </>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Chưa cấu hình `NEXT_PUBLIC_VIETQR_BANK_BIN` và `NEXT_PUBLIC_VIETQR_ACCOUNT_NO`.
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium">Ghi chú giao dịch</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Thu tiền mặt khi nhận phòng"
                  className="min-h-[40px] w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Đơn sẽ chuyển sang trạng thái <strong>Đang ở</strong> mà chưa
                ghi nhận khoản thu mới. Có thể thu bổ sung sau trong Hồ sơ thanh
                toán.
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border px-4 py-2 text-sm hover:bg-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {submitting
                ? "Đang xử lý..."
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
