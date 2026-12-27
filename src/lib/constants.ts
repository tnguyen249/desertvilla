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
  OOO: "Ngừng bán (OOO)",
};

export const HOUSEKEEPING_DOT_COLORS: Record<HousekeepingStatus, string> = {
  CLEAN: "bg-emerald-500",
  DIRTY: "bg-rose-500",
  INSPECTING: "bg-amber-400",
  MAINTENANCE: "bg-slate-500",
  OOO: "bg-rose-800",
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

export const PAYMENT_TYPE_LABELS: Record<
  "PAYMENT" | "DEPOSIT" | "REFUND" | "DEBT",
  string
> = {
  PAYMENT: "Thanh toán",
  DEPOSIT: "Tiền cọc",
  REFUND: "Hoàn tiền",
  DEBT: "Ghi nợ",
};

export const VND_DENOMINATIONS = [
  500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000,
] as const;

export const CHARGE_STATUS_LABELS: Record<"PENDING" | "SERVED" | "VOIDED", string> = {
  PENDING: "Khóa tạm (Chờ phục vụ)",
  SERVED: "Đã phục vụ",
  VOIDED: "Đã hủy món",
};

export const APPROVAL_STATUS_LABELS: Record<
  "PENDING_APPROVAL" | "APPROVED" | "REJECTED",
  string
> = {
  PENDING_APPROVAL: "Chờ quản lý duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
};

export const APPROVAL_REQUEST_TYPE_LABELS: Record<string, string> = {
  DISCOUNT: "Giảm giá / chiết khấu",
  FREE_ROOM_CHANGE: "Đổi phòng miễn phí",
  LATE_CHECKOUT_WAIVER: "Trả phòng trễ không tính phí",
  CANCEL_BOOKING: "Hủy đơn đặt phòng",
  DELETE_CHARGE: "Hủy/xóa món F&B hoặc phụ thu",
  EDIT_PAYMENT: "Sửa giao dịch thanh toán",
  DELETE_PAYMENT: "Xóa/hoàn giao dịch thanh toán",
  REFUND: "Hoàn tiền cho khách",
  DEBT_APPROVAL: "Xác nhận cho khách ghi nợ",
  BACKDATED_ENTRY: "Nhập liệu lùi ngày",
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
