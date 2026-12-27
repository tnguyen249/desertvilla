"use client";

import { useEffect, useState } from "react";
import {
  Check,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
} from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import type { BookingStatus, PaymentMethod } from "@prisma/client";
import type {
  BookingDTO,
  ExtraChargeDTO,
  PaymentDTO,
  RoomDTO,
} from "@/types/calendar";
import {
  BOOKING_SOURCE_LABELS,
  BOOKING_STATUS_BADGE_CLASSES,
  BOOKING_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
  QUICK_EXTRA_CHARGES,
} from "@/lib/constants";
import {
  APP_TIMEZONE,
  formatCurrency,
  formatDate,
  formatDateTime,
} from "@/lib/format";
import { buildVietQrUrl, getVietQrConfig } from "@/lib/vietqr";
import { cn } from "@/lib/utils";
import { CheckInPaymentModal } from "@/components/calendar/CheckInPaymentModal";

interface BookingDetailDrawerProps {
  booking: BookingDTO | null;
  rooms: RoomDTO[];
  onClose: () => void;
  onUpdated: (booking: BookingDTO) => void;
  onRefreshCalendar: () => void;
}

type DrawerTab = "details" | "charges" | "payments";

function toVnDateInput(iso: string): string {
  return formatInTimeZone(new Date(iso), APP_TIMEZONE, "yyyy-MM-dd");
}

export function BookingDetailDrawer({
  booking,
  rooms,
  onClose,
  onUpdated,
  onRefreshCalendar,
}: BookingDetailDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("details");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [checkInModalOpen, setCheckInModalOpen] = useState(false);

  // Form sửa thông tin phòng & khách lưu trú
  const [roomId, setRoomId] = useState("");
  const [checkInDate, setCheckInDate] = useState("");
  const [checkOutDate, setCheckOutDate] = useState("");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [roomPrice, setRoomPrice] = useState(0);
  const [notes, setNotes] = useState("");

  const [guestFullName, setGuestFullName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestIdNumber, setGuestIdNumber] = useState("");
  const [guestNationality, setGuestNationality] = useState("Việt Nam");

  // Form thêm phụ thu
  const [chargeName, setChargeName] = useState("");
  const [chargeQty, setChargeQty] = useState(1);
  const [chargeUnitPrice, setChargeUnitPrice] = useState(0);

  // Sửa phụ thu inline
  const [editingChargeId, setEditingChargeId] = useState<string | null>(null);
  const [editChargeName, setEditChargeName] = useState("");
  const [editChargeQty, setEditChargeQty] = useState(1);
  const [editChargePrice, setEditChargePrice] = useState(0);

  // Form ghi nhận thanh toán
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentType, setPaymentType] = useState<
    "PAYMENT" | "DEPOSIT" | "REFUND" | "DEBT"
  >("PAYMENT");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [paymentNote, setPaymentNote] = useState("");

  // Sửa thanh toán inline
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPaymentAmount, setEditPaymentAmount] = useState(0);
  const [editPaymentMethod, setEditPaymentMethod] =
    useState<PaymentMethod>("CASH");
  const [editPaymentNote, setEditPaymentNote] = useState("");

  useEffect(() => {
    if (!booking) return;
    setTab("details");
    setError(null);
    setNotice(null);
    setConfirmCancel(false);
    setRoomId(booking.roomId);
    setCheckInDate(toVnDateInput(booking.checkIn));
    setCheckOutDate(toVnDateInput(booking.checkOut));
    setAdults(booking.adults);
    setChildren(booking.children);
    setRoomPrice(booking.roomPrice);
    setNotes(booking.notes ?? "");

    setGuestFullName(booking.guest.fullName);
    setGuestPhone(booking.guest.phone ?? "");
    setGuestEmail(booking.guest.email ?? "");
    setGuestIdNumber(booking.guest.idNumber ?? "");
    setGuestNationality(booking.guest.nationality || "Việt Nam");

    setChargeName("");
    setChargeQty(1);
    setChargeUnitPrice(0);
    setEditingChargeId(null);

    const remaining = Math.max(0, booking.totalAmount - booking.paidAmount);
    setPaymentAmount(remaining);
    setPaymentMethod("CASH");
    setPaymentNote("");
    setEditingPaymentId(null);
  }, [booking]);

  if (!booking) return null;

  const extraTotal = booking.extraCharges
    .filter((item) => item.status !== "VOIDED")
    .reduce((sum, item) => sum + item.totalPrice, 0);
  const roomSubtotal = Math.max(0, booking.totalAmount - extraTotal);
  const remainingAmount = Math.max(0, booking.totalAmount - booking.paidAmount);
  const vietQrCfg = getVietQrConfig();
  const vietQrUrl =
    remainingAmount > 0
      ? buildVietQrUrl({
          amount: remainingAmount,
          bookingCode: booking.bookingCode,
          roomNumber: booking.room.roomNumber,
        })
      : null;

  const patchBooking = async (
    payload: Record<string, unknown>,
    successMsg: string,
    closeAfter = false
  ) => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật đơn đặt phòng.");
        return;
      }
      onUpdated(data as BookingDTO);
      onRefreshCalendar();
      setNotice(successMsg);
      setConfirmCancel(false);
      if (closeAfter) {
        onClose();
      }
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = (status: BookingStatus, message: string) => {
    patchBooking({ status }, message, status === "CANCELLED");
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    await patchBooking(
      {
        roomId,
        checkInDate,
        checkOutDate,
        adults,
        children,
        roomPrice,
        notes: notes || null,
        guest: {
          fullName: guestFullName,
          phone: guestPhone || null,
          email: guestEmail || null,
          idNumber: guestIdNumber || null,
          nationality: guestNationality || "Việt Nam",
        },
      },
      "Đã cập nhật thông tin đặt phòng và khách lưu trú."
    );
  };

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/bookings/${booking.id}/charges`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemName: chargeName,
          quantity: chargeQty,
          unitPrice: chargeUnitPrice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể thêm phụ thu.");
        return;
      }
      onUpdated(data as BookingDTO);
      onRefreshCalendar();
      setChargeName("");
      setChargeQty(1);
      setChargeUnitPrice(0);
      setNotice("Đã thêm phụ thu vào hóa đơn phòng.");
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const startEditCharge = (charge: ExtraChargeDTO) => {
    setEditingChargeId(charge.id);
    setEditChargeName(charge.itemName);
    setEditChargeQty(charge.quantity);
    setEditChargePrice(charge.unitPrice);
  };

  const handleSaveEditCharge = async (chargeId: string) => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/bookings/${booking.id}/charges/${chargeId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            itemName: editChargeName,
            quantity: editChargeQty,
            unitPrice: editChargePrice,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật phụ thu.");
        return;
      }
      onUpdated(data as BookingDTO);
      onRefreshCalendar();
      setEditingChargeId(null);
      setNotice("Đã cập nhật khoản phụ thu.");
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCharge = async (charge: ExtraChargeDTO) => {
    if (!window.confirm(`Xóa phụ thu "${charge.itemName}"?`)) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/bookings/${booking.id}/charges/${charge.id}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể xóa phụ thu.");
        return;
      }
      onUpdated(data as BookingDTO);
      onRefreshCalendar();
      setNotice("Đã xóa khoản phụ thu và cập nhật lại tổng tiền.");
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/bookings/${booking.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: paymentAmount,
          type: paymentType,
          method: paymentMethod,
          note: paymentNote || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể ghi nhận thanh toán.");
        return;
      }
      const updated = data as BookingDTO;
      onUpdated(updated);
      onRefreshCalendar();
      setPaymentAmount(Math.max(0, updated.totalAmount - updated.paidAmount));
      setPaymentNote("");
      setNotice("Đã ghi nhận thanh toán thành công.");
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const startEditPayment = (payment: PaymentDTO) => {
    setEditingPaymentId(payment.id);
    setEditPaymentAmount(payment.amount);
    setEditPaymentMethod(payment.method);
    setEditPaymentNote(payment.note ?? "");
  };

  const handleSaveEditPayment = async (paymentId: string) => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/bookings/${booking.id}/payments/${paymentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: editPaymentAmount,
            method: editPaymentMethod,
            note: editPaymentNote || null,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật giao dịch thanh toán.");
        return;
      }
      const updated = data as BookingDTO;
      onUpdated(updated);
      onRefreshCalendar();
      setEditingPaymentId(null);
      setPaymentAmount(Math.max(0, updated.totalAmount - updated.paidAmount));
      setNotice("Đã cập nhật giao dịch thanh toán.");
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (payment: PaymentDTO) => {
    if (
      !window.confirm(
        `Xóa giao dịch ${formatCurrency(payment.amount)} (${PAYMENT_METHOD_LABELS[payment.method]})?`
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/bookings/${booking.id}/payments/${payment.id}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể xóa giao dịch thanh toán.");
        return;
      }
      const updated = data as BookingDTO;
      onUpdated(updated);
      onRefreshCalendar();
      setPaymentAmount(Math.max(0, updated.totalAmount - updated.paidAmount));
      setNotice("Đã xóa giao dịch và tính lại số tiền đã thu.");
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 print:static print:bg-white">
      <div
        className="flex h-full w-full max-w-xl flex-col bg-card text-card-foreground shadow-2xl print:max-w-none print:shadow-none"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b px-5 py-4 print:hidden">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold">{booking.bookingCode}</h2>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                  BOOKING_STATUS_BADGE_CLASSES[booking.status]
                )}
              >
                {BOOKING_STATUS_LABELS[booking.status]}
              </span>
              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
                {BOOKING_SOURCE_LABELS[booking.source]}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {booking.guest.fullName} • Phòng {booking.room.roomNumber} (
              {booking.room.roomType.name})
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

        {/* Nội dung chính */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 print:p-6">
          {/* Phần phiếu in xác nhận (chỉ hiển thị rõ khi in) */}
          <div className="hidden print:block space-y-4 border-b pb-4">
            <div className="text-center">
              <h1 className="text-2xl font-bold">DESERTVILLA</h1>
              <p className="text-sm">PHIẾU XÁC NHẬN ĐẶT PHÒNG / HÓA ĐƠN PHÒNG</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <strong>Mã đặt phòng:</strong> {booking.bookingCode}
              </div>
              <div>
                <strong>Trạng thái:</strong>{" "}
                {BOOKING_STATUS_LABELS[booking.status]}
              </div>
              <div>
                <strong>Khách lưu trú:</strong> {booking.guest.fullName}
              </div>
              <div>
                <strong>Điện thoại:</strong> {booking.guest.phone ?? "—"}
              </div>
              <div>
                <strong>Phòng:</strong> {booking.room.roomNumber} (
                {booking.room.roomType.name} — {booking.room.zone})
              </div>
              <div>
                <strong>Nguồn đặt:</strong>{" "}
                {BOOKING_SOURCE_LABELS[booking.source]}
              </div>
              <div>
                <strong>Nhận phòng:</strong> {formatDateTime(booking.checkIn)}
              </div>
              <div>
                <strong>Trả phòng:</strong> {formatDateTime(booking.checkOut)}
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 print:hidden">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700 print:hidden">
              {notice}
            </div>
          )}

          {/* Tổng quan tài chính */}
          <div className="grid grid-cols-2 gap-2 rounded-lg border bg-secondary/40 p-3 text-sm sm:grid-cols-4">
            <div>
              <div className="text-xs text-muted-foreground">Tiền phòng</div>
              <div className="font-semibold">{formatCurrency(roomSubtotal)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Phụ thu</div>
              <div className="font-semibold">{formatCurrency(extraTotal)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Đã thanh toán</div>
              <div className="font-semibold text-emerald-700">
                {formatCurrency(booking.paidAmount)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Còn lại</div>
              <div className="font-bold text-primary">
                {formatCurrency(remainingAmount)}
              </div>
            </div>
          </div>

          {/* Hành động nhanh */}
          <div className="flex flex-wrap gap-2 print:hidden">
            {booking.status === "CONFIRMED" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (remainingAmount > 0) {
                    setCheckInModalOpen(true);
                  } else {
                    handleStatusChange("CHECKED_IN", "Khách đã nhận phòng.");
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-orange-500 px-3 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                {remainingAmount > 0 ? "Nhận phòng & Thu tiền" : "Nhận phòng"}
              </button>
            )}

            {booking.status === "CHECKED_IN" && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  handleStatusChange(
                    "CHECKED_OUT",
                    "Đã trả phòng. Trạng thái phòng đã tự động chuyển sang Chưa dọn."
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-700 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <LogOut className="h-4 w-4" />
                Trả phòng
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
            >
              <Printer className="h-4 w-4" />
              In phiếu xác nhận
            </button>

            {booking.status !== "CANCELLED" &&
              booking.status !== "CHECKED_OUT" && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmCancel((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                  Hủy phòng
                </button>
              )}
          </div>

          {confirmCancel && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 print:hidden">
              <p className="font-medium">
                Xác nhận hủy đơn đặt phòng {booking.bookingCode}?
              </p>
              <p className="mt-1 text-xs text-rose-700">
                Phòng sẽ được giải phóng ngay trên lịch phòng.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleStatusChange("CANCELLED", "Đã hủy đơn đặt phòng.")
                  }
                  className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                >
                  Đồng ý hủy
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="rounded-md border bg-white px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  Giữ lại
                </button>
              </div>
            </div>
          )}

          {/* Chuyển tab */}
          <div className="flex border-b print:hidden">
            {[
              { id: "details" as const, label: "Khách & Phòng" },
              {
                id: "charges" as const,
                label: `Phụ thu (${booking.extraCharges.length})`,
              },
              {
                id: "payments" as const,
                label: `Thanh toán (${booking.payments.length})`,
              },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  "border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                  tab === item.id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Thông tin khách & Đổi phòng */}
          <div className={cn(tab !== "details" && "hidden print:hidden")}>
            <form onSubmit={handleSaveDetails} className="space-y-4">
              {/* Khối thông tin khách lưu trú */}
              <div className="space-y-3 rounded-lg border bg-secondary/20 p-3">
                <h3 className="text-sm font-semibold">Thông tin khách lưu trú</h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-medium">
                      Họ tên khách <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={guestFullName}
                      onChange={(e) => setGuestFullName(e.target.value)}
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Số điện thoại</label>
                    <input
                      type="tel"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="Chưa có SĐT"
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">CCCD / Hộ chiếu</label>
                    <input
                      type="text"
                      value={guestIdNumber}
                      onChange={(e) => setGuestIdNumber(e.target.value)}
                      placeholder="Chưa có số giấy tờ"
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Email</label>
                    <input
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="Tùy chọn"
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Quốc tịch</label>
                    <input
                      type="text"
                      value={guestNationality}
                      onChange={(e) => setGuestNationality(e.target.value)}
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Khối phòng & thời gian lưu trú */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-sm font-medium">Phòng</label>
                  <select
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.roomNumber} — {r.roomType.name} ({r.zone})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Ngày nhận phòng</label>
                  <input
                    type="date"
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Hiện tại: {formatDateTime(booking.checkIn)}
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Ngày trả phòng</label>
                  <input
                    type="date"
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Hiện tại: {formatDateTime(booking.checkOut)}
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Người lớn</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={adults}
                    onChange={(e) => setAdults(Number(e.target.value))}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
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
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-sm font-medium">
                    Đơn giá phòng / đêm (₫)
                  </label>
                  <input
                    type="number"
                    min={100}
                    step={1}
                    value={roomPrice}
                    onChange={(e) => setRoomPrice(Number(e.target.value))}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-sm font-medium">Ghi chú</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                >
                  {saving ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>

          {/* Tab 2: Phụ thu (có sửa/xóa inline) */}
          <div className={cn("space-y-4", tab !== "charges" && "hidden print:block")}>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Danh sách phụ thu</h3>
              {booking.extraCharges.length === 0 ? (
                <p className="rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">
                  Chưa có phụ thu nào.
                </p>
              ) : (
                <div className="divide-y rounded-md border">
                  {booking.extraCharges.map((charge) =>
                    editingChargeId === charge.id ? (
                      <div key={charge.id} className="space-y-2 bg-secondary/30 p-3">
                        <input
                          type="text"
                          value={editChargeName}
                          onChange={(e) => setEditChargeName(e.target.value)}
                          className="w-full rounded border bg-background px-2.5 py-1.5 text-sm"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min={1}
                            value={editChargeQty}
                            onChange={(e) => setEditChargeQty(Number(e.target.value))}
                            className="rounded border bg-background px-2.5 py-1.5 text-sm"
                          />
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={editChargePrice}
                            onChange={(e) => setEditChargePrice(Number(e.target.value))}
                            className="rounded border bg-background px-2.5 py-1.5 text-sm"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingChargeId(null)}
                            className="rounded border bg-background px-2.5 py-1 text-xs hover:bg-muted"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSaveEditCharge(charge.id)}
                            className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                          >
                            <Check className="h-3 w-3" />
                            Lưu
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={charge.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <div>
                          <div className="font-medium">{charge.itemName}</div>
                          <div className="text-xs text-muted-foreground">
                            {charge.quantity} × {formatCurrency(charge.unitPrice)} •{" "}
                            {formatDate(charge.createdAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">
                            {formatCurrency(charge.totalPrice)}
                          </span>
                          <div className="flex items-center gap-1 print:hidden">
                            <button
                              type="button"
                              onClick={() => startEditCharge(charge)}
                              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                              title="Sửa phụ thu"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCharge(charge)}
                              className="rounded p-1 text-rose-600 hover:bg-rose-50"
                              title="Xóa phụ thu"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={handleAddCharge}
              className="space-y-3 rounded-lg border bg-secondary/20 p-3 print:hidden"
            >
              <h4 className="text-sm font-semibold">Thêm phụ thu mới</h4>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_EXTRA_CHARGES.map((preset) => (
                  <button
                    key={preset.itemName}
                    type="button"
                    onClick={() => {
                      setChargeName(preset.itemName);
                      setChargeUnitPrice(preset.unitPrice);
                      setChargeQty(1);
                    }}
                    className="rounded-full border bg-background px-2.5 py-1 text-xs hover:bg-muted"
                  >
                    + {preset.itemName}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={chargeName}
                  onChange={(e) => setChargeName(e.target.value)}
                  placeholder="Tên dịch vụ / phụ thu"
                  required
                  className="rounded-md border bg-background px-3 py-2 text-sm sm:col-span-3"
                />
                <input
                  type="number"
                  min={1}
                  value={chargeQty}
                  onChange={(e) => setChargeQty(Number(e.target.value))}
                  placeholder="Số lượng"
                  required
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={chargeUnitPrice}
                  onChange={(e) => setChargeUnitPrice(Number(e.target.value))}
                  placeholder="Đơn giá (₫)"
                  required
                  className="rounded-md border bg-background px-3 py-2 text-sm sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                Thêm phụ thu ({formatCurrency(chargeQty * chargeUnitPrice)})
              </button>
            </form>
          </div>

          {/* Tab 3: Thanh toán (có sửa/xóa inline) */}
          <div className={cn("space-y-4", tab !== "payments" && "hidden print:block")}>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Lịch sử thanh toán</h3>
              {booking.payments.length === 0 ? (
                <p className="rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">
                  Chưa ghi nhận thanh toán nào.
                </p>
              ) : (
                <div className="divide-y rounded-md border">
                  {booking.payments.map((payment) =>
                    editingPaymentId === payment.id ? (
                      <div key={payment.id} className="space-y-2 bg-secondary/30 p-3">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={editPaymentAmount}
                            onChange={(e) =>
                              setEditPaymentAmount(Number(e.target.value))
                            }
                            className="rounded border bg-background px-2.5 py-1.5 text-sm"
                          />
                          <select
                            value={editPaymentMethod}
                            onChange={(e) =>
                              setEditPaymentMethod(e.target.value as PaymentMethod)
                            }
                            className="rounded border bg-background px-2.5 py-1.5 text-sm"
                          >
                            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, l]) => (
                              <option key={k} value={k}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          type="text"
                          value={editPaymentNote}
                          onChange={(e) => setEditPaymentNote(e.target.value)}
                          placeholder="Ghi chú giao dịch"
                          className="w-full rounded border bg-background px-2.5 py-1.5 text-sm"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingPaymentId(null)}
                            className="rounded border bg-background px-2.5 py-1 text-xs hover:bg-muted"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSaveEditPayment(payment.id)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3 w-3" />
                            Lưu
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={payment.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 font-medium">
                            <span>{PAYMENT_METHOD_LABELS[payment.method]}</span>
                            {payment.type && payment.type !== "PAYMENT" && (
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                  payment.type === "DEPOSIT"
                                    ? "bg-blue-100 text-blue-800"
                                    : payment.type === "REFUND"
                                      ? "bg-rose-100 text-rose-800"
                                      : "bg-amber-100 text-amber-800"
                                )}
                              >
                                {PAYMENT_TYPE_LABELS[payment.type]}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatDateTime(payment.paidAt)}
                            {payment.note ? ` • ${payment.note}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-emerald-700">
                            {formatCurrency(payment.amount)}
                          </span>
                          <div className="flex items-center gap-1 print:hidden">
                            <button
                              type="button"
                              onClick={() => startEditPayment(payment)}
                              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                              title="Sửa thanh toán"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(payment)}
                              className="rounded p-1 text-rose-600 hover:bg-rose-50"
                              title="Xóa thanh toán"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={handleAddPayment}
              className="space-y-3 rounded-lg border bg-secondary/20 p-3 print:hidden"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">Ghi nhận thanh toán</h4>
                {remainingAmount > 0 && (
                  <button
                    type="button"
                    onClick={() => setPaymentAmount(remainingAmount)}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Điền số còn lại ({formatCurrency(remainingAmount)})
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(Number(e.target.value))}
                  placeholder="Số tiền (₫)"
                  required
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                />
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={paymentType}
                  onChange={(e) =>
                    setPaymentType(
                      e.target.value as "PAYMENT" | "DEPOSIT" | "REFUND" | "DEBT"
                    )
                  }
                  className="rounded-md border bg-background px-3 py-2 text-sm sm:col-span-2"
                >
                  {(
                    Object.entries(PAYMENT_TYPE_LABELS) as Array<
                      ["PAYMENT" | "DEPOSIT" | "REFUND" | "DEBT", string]
                    >
                  ).map(([key, label]) => (
                    <option key={key} value={key}>
                      Loại giao dịch: {label}
                      {key === "REFUND" || key === "DEBT"
                        ? " (Chỉ ADMIN duyệt)"
                        : ""}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="Ghi chú giao dịch (tùy chọn)"
                  className="rounded-md border bg-background px-3 py-2 text-sm sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                Ghi nhận thu tiền
              </button>
            </form>

            {/* Khối mã VietQR chuyển khoản nhanh (hiển thị cả trên bản in hóa đơn) */}
            {remainingAmount > 0 && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 text-center sm:text-left">
                <div className="flex flex-col items-center gap-3 sm:flex-row">
                  {vietQrUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={vietQrUrl}
                      alt={`Mã VietQR thanh toán ${booking.bookingCode}`}
                      className="h-36 w-36 rounded-md border bg-white p-1"
                    />
                  ) : (
                    <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-md border border-dashed border-blue-300 bg-white px-2 text-center text-[11px] text-muted-foreground">
                      Chưa cấu hình tài khoản VietQR
                    </div>
                  )}
                  <div className="space-y-1 text-xs">
                    <div className="text-sm font-semibold text-blue-900">
                      Quét mã VietQR để chuyển khoản
                    </div>
                    <div>
                      Số tiền cần thanh toán:{" "}
                      <span className="font-bold text-primary">
                        {formatCurrency(remainingAmount)}
                      </span>
                    </div>
                    <div>
                      Nội dung CK:{" "}
                      <span className="font-mono font-semibold">
                        DesertVilla {booking.bookingCode}
                      </span>
                    </div>
                    {vietQrCfg.isConfigured ? (
                      <div className="text-muted-foreground">
                        STK: {vietQrCfg.accountNo} • {vietQrCfg.accountName}
                      </div>
                    ) : (
                      <div className="text-[11px] text-muted-foreground">
                        Cấu hình `NEXT_PUBLIC_VIETQR_BANK_BIN` và
                        `NEXT_PUBLIC_VIETQR_ACCOUNT_NO` trong `.env` để hiển thị
                        mã QR tự động.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <CheckInPaymentModal
        booking={checkInModalOpen ? booking : null}
        onClose={() => setCheckInModalOpen(false)}
        onSuccess={(updated, msg) => {
          setCheckInModalOpen(false);
          onUpdated(updated);
          onRefreshCalendar();
          setPaymentAmount(Math.max(0, updated.totalAmount - updated.paidAmount));
          setNotice(msg);
        }}
      />
    </div>
  );
}
