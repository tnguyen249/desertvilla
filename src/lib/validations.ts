import { z } from "zod";

export const bookingSourceSchema = z.enum([
  "DIRECT",
  "BOOKING_COM",
  "AGODA",
  "WALK_IN",
  "FACEBOOK",
]);

export const bookingStatusSchema = z.enum([
  "CONFIRMED",
  "CHECKED_IN",
  "CHECKED_OUT",
  "CANCELLED",
  "NO_SHOW",
]);

export const paymentMethodSchema = z.enum([
  "CASH",
  "BANK_TRANSFER",
  "CARD",
  "OTA_COLLECT",
]);

export const createBookingSchema = z.object({
  roomId: z.string().min(1, "Vui lòng chọn phòng."),
  guestName: z.string().trim().min(1, "Vui lòng nhập họ tên khách lưu trú."),
  guestPhone: z.string().trim().optional().nullable(),
  guestEmail: z
    .string()
    .trim()
    .email("Địa chỉ email không hợp lệ.")
    .optional()
    .nullable()
    .or(z.literal("")),
  guestIdNumber: z.string().trim().optional().nullable(),
  guestIdImageUrl: z.string().trim().max(4_000_000, "Ảnh giấy tờ quá lớn.").optional().nullable(),
  guestNationality: z.string().trim().optional().default("Việt Nam"),
  checkInDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày nhận phòng không hợp lệ."),
  checkOutDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày trả phòng không hợp lệ."),
  adults: z.coerce.number().int().min(1, "Số người lớn tối thiểu là 1.").max(20),
  children: z.coerce.number().int().min(0).max(20).default(0),
  roomPrice: z.coerce
    .number()
    .int()
    .min(100, "Đơn giá phòng tối thiểu là 100 ₫."),
  source: bookingSourceSchema.default("DIRECT"),
  status: bookingStatusSchema.optional().default("CONFIRMED"),
  notes: z.string().trim().optional().nullable(),
  initialPaymentAmount: z.coerce.number().int().min(0).optional().default(0),
  initialPaymentMethod: paymentMethodSchema.optional().default("CASH"),
});

export const updateBookingSchema = z.object({
  roomId: z.string().min(1).optional(),
  checkInDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày nhận phòng không hợp lệ.")
    .optional(),
  checkOutDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày trả phòng không hợp lệ.")
    .optional(),
  adults: z.coerce.number().int().min(1).max(20).optional(),
  children: z.coerce.number().int().min(0).max(20).optional(),
  roomPrice: z.coerce
    .number()
    .int()
    .min(100, "Đơn giá phòng tối thiểu là 100 ₫.")
    .optional(),
  source: bookingSourceSchema.optional(),
  status: bookingStatusSchema.optional(),
  notes: z.string().trim().optional().nullable(),
  guest: z
    .object({
      fullName: z.string().trim().min(1, "Họ tên khách không được để trống."),
      phone: z.string().trim().optional().nullable(),
      email: z
        .string()
        .trim()
        .email("Địa chỉ email không hợp lệ.")
        .optional()
        .nullable()
        .or(z.literal("")),
      idNumber: z.string().trim().optional().nullable(),
      idImageUrl: z.string().trim().max(4_000_000, "Ảnh giấy tờ quá lớn.").optional().nullable(),
      nationality: z.string().trim().optional(),
      notes: z.string().trim().optional().nullable(),
    })
    .optional(),
  checkInPayment: z
    .object({
      amount: z.coerce
        .number()
        .int()
        .min(1, "Số tiền thanh toán khi nhận phòng phải lớn hơn 0."),
      method: paymentMethodSchema.default("CASH"),
      note: z.string().trim().optional().nullable(),
    })
    .optional(),
});

export const updateGuestSchema = z.object({
  fullName: z.string().trim().min(1, "Vui lòng nhập họ tên khách lưu trú."),
  phone: z.string().trim().optional().nullable(),
  email: z
    .string()
    .trim()
    .email("Địa chỉ email không hợp lệ.")
    .optional()
    .nullable()
    .or(z.literal("")),
  idNumber: z.string().trim().optional().nullable(),
  nationality: z.string().trim().min(1).optional().default("Việt Nam"),
  notes: z.string().trim().optional().nullable(),
});

export const createExtraChargeSchema = z.object({
  itemName: z.string().trim().min(1, "Vui lòng nhập tên dịch vụ/phụ thu."),
  quantity: z.coerce.number().int().min(1, "Số lượng tối thiểu là 1.").max(1000),
  unitPrice: z.coerce.number().int().min(0, "Đơn giá không được âm."),
});

export const chargeStatusSchema = z.enum(["PENDING", "SERVED", "VOIDED"]);

export const updateExtraChargeSchema = z.object({
  itemName: z.string().trim().min(1, "Vui lòng nhập tên dịch vụ/phụ thu.").optional(),
  quantity: z.coerce.number().int().min(1, "Số lượng tối thiểu là 1.").max(1000).optional(),
  unitPrice: z.coerce.number().int().min(0, "Đơn giá không được âm.").optional(),
  status: chargeStatusSchema.optional(),
  voidReason: z.string().trim().optional().nullable(),
});

export const paymentTypeSchema = z.enum([
  "PAYMENT",
  "DEPOSIT",
  "REFUND",
  "DEBT",
]);

export const createPaymentSchema = z.object({
  amount: z.coerce.number().int().min(1, "Số tiền thanh toán phải lớn hơn 0."),
  type: paymentTypeSchema.optional().default("PAYMENT"),
  method: paymentMethodSchema.default("CASH"),
  note: z.string().trim().optional().nullable(),
});

export const updatePaymentSchema = z.object({
  amount: z.coerce.number().int().min(1, "Số tiền thanh toán phải lớn hơn 0.").optional(),
  type: paymentTypeSchema.optional(),
  method: paymentMethodSchema.optional(),
  note: z.string().trim().optional().nullable(),
});

export const roomTypeSchema = z.object({
  name: z.string().trim().min(1, "Vui lòng nhập tên hạng phòng."),
  basePrice: z.coerce.number().int().min(100, "Giá ngày thường tối thiểu là 100 ₫."),
  weekendPrice: z.coerce.number().int().min(100, "Giá cuối tuần tối thiểu là 100 ₫.").nullable().optional(),
  maxGuests: z.coerce.number().int().min(1, "Số khách tối đa ít nhất là 1.").max(20),
  description: z.string().trim().nullable().optional(),
});

export const createRoomSchema = z.object({
  roomNumber: z.string().trim().min(1, "Vui lòng nhập số phòng."),
  zone: z.string().trim().min(1, "Vui lòng nhập khu vực/dãy phòng."),
  roomTypeId: z.string().min(1, "Vui lòng chọn hạng phòng."),
});

function isValidEvidenceUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:image/")
  );
}

export const createCashTransactionSchema = z
  .object({
    direction: z.enum(["INCOME", "EXPENSE"]),
    category: z.string().trim().min(1, "Vui lòng nhập danh mục thu/chi."),
    amount: z.coerce.number().int().min(1, "Số tiền phải lớn hơn 0."),
    method: paymentMethodSchema.default("CASH"),
    note: z.string().trim().optional().nullable(),
    receiptImageUrl: z
      .string()
      .trim()
      .max(4_000_000, "Ảnh chứng từ quá lớn (tối đa ~3MB).")
      .optional()
      .nullable(),
    occurredAt: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.direction === "EXPENSE" && !isValidEvidenceUrl(data.receiptImageUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["receiptImageUrl"],
        message:
          "Phiếu chi bắt buộc phải đính kèm ảnh chụp hóa đơn/biên lai gốc (chứng từ hợp lệ).",
      });
    }
  });

export const approvalRequestTypeSchema = z.enum([
  "DISCOUNT",
  "FREE_ROOM_CHANGE",
  "LATE_CHECKOUT_WAIVER",
  "CANCEL_BOOKING",
  "DELETE_CHARGE",
  "EDIT_PAYMENT",
  "DELETE_PAYMENT",
  "REFUND",
  "DEBT_APPROVAL",
  "BACKDATED_ENTRY",
]);

export const createApprovalRequestSchema = z.object({
  requestType: approvalRequestTypeSchema,
  entityType: z.string().trim().min(1, "Thiếu loại đối tượng."),
  entityId: z.string().trim().optional().nullable(),
  reason: z.string().trim().min(3, "Vui lòng nhập lý do gửi duyệt (tối thiểu 3 ký tự)."),
  payload: z.record(z.string(), z.unknown()).optional().nullable(),
});

export const reviewApprovalRequestSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewNote: z.string().trim().optional().nullable(),
});

export const createShiftHandoverSchema = z.object({
  shiftName: z.string().trim().min(1, "Vui lòng chọn hoặc nhập tên ca."),
  staffName: z.string().trim().min(1, "Vui lòng nhập tên nhân viên bàn giao."),
  openedAt: z.string().min(1, "Thiếu thời điểm bắt đầu ca."),
  openingCash: z.coerce.number().int().min(0).default(0),
  closingCash: z.coerce.number().int().min(0).default(0),
  denominations: z.record(z.string(), z.coerce.number().int().min(0)).optional().nullable(),
  note: z.string().trim().optional().nullable(),
});
