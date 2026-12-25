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
    .min(0, "Đơn giá phòng không được âm."),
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
  roomPrice: z.coerce.number().int().min(0).optional(),
  source: bookingSourceSchema.optional(),
  status: bookingStatusSchema.optional(),
  notes: z.string().trim().optional().nullable(),
});

export const createExtraChargeSchema = z.object({
  itemName: z.string().trim().min(1, "Vui lòng nhập tên dịch vụ/phụ thu."),
  quantity: z.coerce.number().int().min(1, "Số lượng tối thiểu là 1.").max(1000),
  unitPrice: z.coerce.number().int().min(0, "Đơn giá không được âm."),
});

export const createPaymentSchema = z.object({
  amount: z.coerce.number().int().min(1, "Số tiền thanh toán phải lớn hơn 0."),
  method: paymentMethodSchema.default("CASH"),
  note: z.string().trim().optional().nullable(),
});
