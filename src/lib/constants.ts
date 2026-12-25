import type {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  PaymentMethod,
  UserRole,
} from "@prisma/client";

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Quản trị viên",
  MANAGER: "Quản lý",
  RECEPTIONIST: "Lễ tân",
};

export const HOUSEKEEPING_LABELS: Record<HousekeepingStatus, string> = {
  CLEAN: "Sẵn sàng",
  DIRTY: "Chưa dọn",
  INSPECTING: "Đang kiểm tra",
  MAINTENANCE: "Bảo trì",
};

export const HOUSEKEEPING_DOT_COLORS: Record<HousekeepingStatus, string> = {
  CLEAN: "bg-emerald-500",
  DIRTY: "bg-rose-500",
  INSPECTING: "bg-amber-400",
  MAINTENANCE: "bg-slate-500",
};

export const BOOKING_SOURCE_LABELS: Record<BookingSource, string> = {
  DIRECT: "Trực tiếp",
  BOOKING_COM: "Booking.com",
  AGODA: "Agoda",
  WALK_IN: "Khách lẻ",
  FACEBOOK: "Facebook",
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đang ở",
  CHECKED_OUT: "Đã trả phòng",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Không đến",
};

export const BOOKING_STATUS_BADGE_CLASSES: Record<BookingStatus, string> = {
  CONFIRMED: "bg-blue-100 text-blue-800 border-blue-200",
  CHECKED_IN: "bg-orange-100 text-orange-800 border-orange-200",
  CHECKED_OUT: "bg-slate-100 text-slate-700 border-slate-200",
  CANCELLED: "bg-rose-100 text-rose-800 border-rose-200",
  NO_SHOW: "bg-amber-100 text-amber-800 border-amber-200",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  OTA_COLLECT: "Thu hộ OTA",
};

/**
 * Màu sắc thanh đặt phòng trên Lịch phòng (Timeline / Tape Chart):
 * - Đang ở: Cam
 * - Đã trả phòng: Xám
 * - Booking.com: Xanh dương
 * - Trực tiếp / Khách lẻ / Facebook: Xanh lá
 * - Agoda: Xanh chàm (phân biệt nhẹ với Booking.com)
 */
export function getBookingBarClasses(
  status: BookingStatus,
  source: BookingSource
): string {
  if (status === "CHECKED_IN") {
    return "bg-orange-500 hover:bg-orange-600 text-white border-orange-600";
  }
  if (status === "CHECKED_OUT") {
    return "bg-slate-400 hover:bg-slate-500 text-white border-slate-500";
  }
  if (status === "CANCELLED" || status === "NO_SHOW") {
    return "bg-rose-200 hover:bg-rose-300 text-rose-900 border-rose-300 line-through";
  }

  switch (source) {
    case "BOOKING_COM":
      return "bg-blue-600 hover:bg-blue-700 text-white border-blue-700";
    case "AGODA":
      return "bg-sky-600 hover:bg-sky-700 text-white border-sky-700";
    case "DIRECT":
    case "WALK_IN":
    case "FACEBOOK":
    default:
      return "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700";
  }
}

export const QUICK_EXTRA_CHARGES = [
  { itemName: "Nước suối", unitPrice: 15000 },
  { itemName: "Giặt ủi", unitPrice: 80000 },
  { itemName: "Thuê xe máy", unitPrice: 150000 },
  { itemName: "Ăn sáng thêm", unitPrice: 100000 },
  { itemName: "Phụ thu nhận phòng sớm", unitPrice: 200000 },
  { itemName: "Phụ thu trả phòng trễ", unitPrice: 200000 },
];
