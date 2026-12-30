import {
  BookingSource,
  BookingStatus,
  ChargeStatus,
  HousekeepingStatus,
  PaymentMethod,
  PaymentType,
  Prisma,
} from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, formatDate } from "@/lib/format";

export class BookingError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "BookingError";
    this.statusCode = statusCode;
  }
}

/**
 * Chuyển chuỗi ngày YYYY-MM-DD sang Date UTC theo giờ nhận phòng (14:00)
 * hoặc trả phòng (12:00) ở múi giờ Asia/Ho_Chi_Minh.
 */
export function toCheckInDateTime(dateStr: string): Date {
  return fromZonedTime(`${dateStr}T14:00:00`, APP_TIMEZONE);
}

export function toCheckOutDateTime(dateStr: string): Date {
  return fromZonedTime(`${dateStr}T12:00:00`, APP_TIMEZONE);
}

/**
 * Tính số đêm lưu trú giữa checkIn và checkOut theo ngày nghiệp vụ Asia/Ho_Chi_Minh.
 */
export function calculateNights(checkIn: Date, checkOut: Date): number {
  const inStr = formatInTimeZone(checkIn, APP_TIMEZONE, "yyyy-MM-dd");
  const outStr = formatInTimeZone(checkOut, APP_TIMEZONE, "yyyy-MM-dd");
  const [iy, im, id] = inStr.split("-").map(Number);
  const [oy, om, od] = outStr.split("-").map(Number);
  const inUtc = Date.UTC(iy, im - 1, id);
  const outUtc = Date.UTC(oy, om - 1, od);
  const diffDays = Math.round((outUtc - inUtc) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}

/**
 * Chuyển ngày hiện tại sang chuỗi YYYY-MM-DD theo múi giờ Asia/Ho_Chi_Minh.
 */
export function getTodayVnDateString(): string {
  return formatInTimeZone(new Date(), APP_TIMEZONE, "yyyy-MM-dd");
}

/**
 * Cộng/trừ ngày trên chuỗi YYYY-MM-DD an toàn (không lệ thuộc múi giờ server).
 */
export function addDaysToDateString(dateStr: string, offsetDays: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return dt.toISOString().slice(0, 10);
}

function generateBookingCode(): string {
  const datePart = formatInTimeZone(new Date(), APP_TIMEZONE, "yyMMdd");
  const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `DV-${datePart}-${randomPart}`;
}

/**
 * Kiểm tra bắt buộc checkIn < checkOut (cả về mặt thời điểm và ngày lưu trú).
 */
export function validateDateRange(checkIn: Date, checkOut: Date): void {
  if (!(checkIn instanceof Date) || Number.isNaN(checkIn.getTime())) {
    throw new BookingError("Ngày nhận phòng không hợp lệ.", 400);
  }
  if (!(checkOut instanceof Date) || Number.isNaN(checkOut.getTime())) {
    throw new BookingError("Ngày trả phòng không hợp lệ.", 400);
  }
  if (checkIn >= checkOut) {
    throw new BookingError(
      "Ngày trả phòng phải sau ngày nhận phòng.",
      400
    );
  }
}

/**
 * Kiểm tra trùng lịch trong cùng một transaction.
 * Không cho phép 2 đơn còn hiệu lực giữ phòng (khác CANCELLED / NO_SHOW / CHECKED_OUT)
 * giao thoa ngày trên cùng 1 phòng.
 */
async function ensureNoOverlap(
  tx: Prisma.TransactionClient,
  params: {
    roomId: string;
    checkIn: Date;
    checkOut: Date;
    excludeBookingId?: string;
  }
): Promise<void> {
  const conflict = await tx.booking.findFirst({
    where: {
      roomId: params.roomId,
      status: {
        notIn: [
          BookingStatus.CANCELLED,
          BookingStatus.NO_SHOW,
          BookingStatus.CHECKED_OUT,
        ],
      },
      ...(params.excludeBookingId
        ? { id: { not: params.excludeBookingId } }
        : {}),
      checkIn: { lt: params.checkOut },
      checkOut: { gt: params.checkIn },
    },
    select: {
      bookingCode: true,
      checkIn: true,
      checkOut: true,
      guest: { select: { fullName: true } },
    },
  });

  if (conflict) {
    throw new BookingError(
      `Phòng đã có đặt phòng ${conflict.bookingCode} (${conflict.guest.fullName}) từ ${formatDate(conflict.checkIn)} đến ${formatDate(conflict.checkOut)}. Vui lòng chọn phòng hoặc ngày khác.`,
      409
    );
  }
}

const bookingDetailInclude = {
  room: {
    include: {
      roomType: true,
    },
  },
  guest: true,
  extraCharges: {
    orderBy: { createdAt: "asc" as const },
  },
  payments: {
    orderBy: { paidAt: "asc" as const },
  },
};

export interface CreateBookingInput {
  roomId: string;
  guestName: string;
  guestPhone?: string | null;
  guestEmail?: string | null;
  guestIdNumber?: string | null;
  guestIdImageUrl?: string | null;
  guestNationality?: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  roomPrice: number;
  source: BookingSource;
  status?: BookingStatus;
  notes?: string | null;
  initialPaymentAmount?: number;
  initialPaymentMethod?: PaymentMethod;
}

export async function createBooking(input: CreateBookingInput) {
  const checkIn = toCheckInDateTime(input.checkInDate);
  const checkOut = toCheckOutDateTime(input.checkOutDate);
  validateDateRange(checkIn, checkOut);

  const normalizedIdNumber = input.guestIdNumber?.trim() || null;
  const normalizedIdImageUrl = input.guestIdImageUrl?.trim() || null;
  if (
    input.status === BookingStatus.CHECKED_IN &&
    !normalizedIdNumber &&
    !normalizedIdImageUrl
  ) {
    throw new BookingError(
      "Bắt buộc nhập số CCCD/Hộ chiếu hoặc đính kèm ảnh giấy tờ tùy thân khi nhận phòng ngay.",
      400
    );
  }

  const isBackdated = input.checkInDate < getTodayVnDateString();
  const nights = calculateNights(checkIn, checkOut);
  const totalAmount = nights * input.roomPrice;
  const initialPayment = input.initialPaymentAmount ?? 0;

  return prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { id: input.roomId },
      select: { id: true, roomNumber: true, housekeepingStatus: true },
    });
    if (!room) {
      throw new BookingError("Không tìm thấy phòng đã chọn.", 404);
    }
    if (
      room.housekeepingStatus === HousekeepingStatus.MAINTENANCE ||
      room.housekeepingStatus === HousekeepingStatus.OOO
    ) {
      throw new BookingError(
        `Phòng ${room.roomNumber} hiện đang ${room.housekeepingStatus === HousekeepingStatus.OOO ? "Ngừng bán (OOO)" : "Bảo trì"}. Vui lòng chọn phòng khác hoặc chuyển phòng sang Sẵn sàng trước.`,
        409
      );
    }

    await ensureNoOverlap(tx, {
      roomId: input.roomId,
      checkIn,
      checkOut,
    });

    // Tự động tái sử dụng hồ sơ khách quen theo CCCD hoặc SĐT
    const normalizedPhone = input.guestPhone?.trim() || null;
    let guest = null as { id: string } | null;

    if (normalizedIdNumber || normalizedPhone) {
      const orConditions: Prisma.GuestWhereInput[] = [];
      if (normalizedIdNumber) {
        orConditions.push({ idNumber: normalizedIdNumber });
      }
      if (normalizedPhone) {
        orConditions.push({ phone: normalizedPhone });
      }
      const existingGuest = await tx.guest.findFirst({
        where: {
          OR: orConditions,
          fullName: { not: "Khách Booking.com" },
        },
        orderBy: { updatedAt: "desc" },
      });

      if (existingGuest) {
        guest = await tx.guest.update({
          where: { id: existingGuest.id },
          data: {
            fullName: input.guestName,
            phone: normalizedPhone ?? existingGuest.phone,
            email: input.guestEmail?.trim() || existingGuest.email,
            idNumber: normalizedIdNumber ?? existingGuest.idNumber,
            idImageUrl: normalizedIdImageUrl ?? existingGuest.idImageUrl,
            nationality: input.guestNationality || existingGuest.nationality,
          },
          select: { id: true },
        });
      }
    }

    if (!guest) {
      guest = await tx.guest.create({
        data: {
          fullName: input.guestName,
          phone: normalizedPhone,
          email: input.guestEmail?.trim() || null,
          idNumber: normalizedIdNumber,
          idImageUrl: normalizedIdImageUrl,
          nationality: input.guestNationality || "Việt Nam",
        },
        select: { id: true },
      });
    }

    const booking = await tx.booking.create({
      data: {
        bookingCode: generateBookingCode(),
        roomId: input.roomId,
        guestId: guest.id,
        checkIn,
        checkOut,
        adults: input.adults,
        children: input.children,
        roomPrice: input.roomPrice,
        totalAmount,
        paidAmount: initialPayment,
        source: input.source,
        status: input.status ?? BookingStatus.CONFIRMED,
        isBackdated,
        notes: input.notes || null,
        ...(initialPayment > 0
          ? {
              payments: {
                create: {
                  amount: initialPayment,
                  method: input.initialPaymentMethod ?? PaymentMethod.CASH,
                  note:
                    input.status === BookingStatus.CHECKED_IN
                      ? "Thanh toán khi nhận phòng"
                      : "Tiền cọc khi tạo đặt phòng",
                },
              },
            }
          : {}),
      },
      include: bookingDetailInclude,
    });

    return booking;
  });
}

export interface UpdateBookingInput {
  roomId?: string;
  checkInDate?: string;
  checkOutDate?: string;
  adults?: number;
  children?: number;
  roomPrice?: number;
  source?: BookingSource;
  status?: BookingStatus;
  notes?: string | null;
  guest?: {
    fullName: string;
    phone?: string | null;
    email?: string | null;
    idNumber?: string | null;
    idImageUrl?: string | null;
    nationality?: string;
    notes?: string | null;
  };
  checkInPayment?: {
    amount: number;
    method: PaymentMethod;
    note?: string | null;
  };
}

const DEFAULT_OTA_GUEST_NAME = "Khách Booking.com";

export async function updateBooking(id: string, input: UpdateBookingInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.booking.findUnique({
      where: { id },
      include: {
        extraCharges: { select: { totalPrice: true, status: true } },
        guest: true,
      },
    });

    if (!existing) {
      throw new BookingError("Không tìm thấy đơn đặt phòng.", 404);
    }

    const nextRoomId = input.roomId ?? existing.roomId;
    const nextCheckIn = input.checkInDate
      ? toCheckInDateTime(input.checkInDate)
      : existing.checkIn;
    const nextCheckOut = input.checkOutDate
      ? toCheckOutDateTime(input.checkOutDate)
      : existing.checkOut;
    const nextStatus = input.status ?? existing.status;
    const nextRoomPrice = input.roomPrice ?? existing.roomPrice;

    validateDateRange(nextCheckIn, nextCheckOut);

    if (nextRoomId !== existing.roomId) {
      const targetRoom = await tx.room.findUnique({
        where: { id: nextRoomId },
        select: { id: true, roomNumber: true, housekeepingStatus: true },
      });
      if (!targetRoom) {
        throw new BookingError("Không tìm thấy phòng muốn chuyển đến.", 404);
      }
      if (
        targetRoom.housekeepingStatus === HousekeepingStatus.MAINTENANCE ||
        targetRoom.housekeepingStatus === HousekeepingStatus.OOO
      ) {
        throw new BookingError(
          `Phòng ${targetRoom.roomNumber} hiện đang ${targetRoom.housekeepingStatus === HousekeepingStatus.OOO ? "Ngừng bán (OOO)" : "Bảo trì"}, không thể chuyển đơn sang phòng này.`,
          409
        );
      }
    }

    // Chỉ kiểm tra trùng lịch nếu trạng thái mới còn hiệu lực giữ phòng
    const occupiesRoom =
      nextStatus !== BookingStatus.CANCELLED &&
      nextStatus !== BookingStatus.NO_SHOW &&
      nextStatus !== BookingStatus.CHECKED_OUT;

    if (occupiesRoom) {
      await ensureNoOverlap(tx, {
        roomId: nextRoomId,
        checkIn: nextCheckIn,
        checkOut: nextCheckOut,
        excludeBookingId: existing.id,
      });
    }

    const nights = calculateNights(nextCheckIn, nextCheckOut);
    const extraTotal = existing.extraCharges
      .filter((charge) => charge.status !== ChargeStatus.VOIDED)
      .reduce((sum, charge) => sum + charge.totalPrice, 0);
    const nextTotalAmount = nights * nextRoomPrice + extraTotal;

    const effectiveIdNumber =
      input.guest?.idNumber !== undefined
        ? input.guest.idNumber?.trim() || null
        : existing.guest.idNumber;
    const effectiveIdImageUrl =
      input.guest?.idImageUrl !== undefined
        ? input.guest.idImageUrl?.trim() || null
        : existing.guest.idImageUrl;

    if (
      existing.status !== BookingStatus.CHECKED_IN &&
      nextStatus === BookingStatus.CHECKED_IN &&
      !effectiveIdNumber &&
      !effectiveIdImageUrl
    ) {
      throw new BookingError(
        "Bắt buộc nhập số CCCD/Hộ chiếu hoặc đính kèm ảnh giấy tờ tùy thân trước khi nhận phòng.",
        400
      );
    }

    let nextGuestId = existing.guestId;
    if (input.guest) {
      const cleanName = input.guest.fullName.trim();
      const cleanPhone = input.guest.phone?.trim() || null;
      const cleanEmail = input.guest.email?.trim() || null;
      const cleanIdNumber = input.guest.idNumber?.trim() || null;
      const cleanIdImageUrl =
        input.guest.idImageUrl !== undefined
          ? input.guest.idImageUrl?.trim() || null
          : existing.guest.idImageUrl;
      const cleanNationality =
        input.guest.nationality?.trim() || existing.guest.nationality || "Việt Nam";
      const cleanNotes =
        input.guest.notes !== undefined
          ? input.guest.notes?.trim() || null
          : existing.guest.notes;

      // Nếu đơn đang gắn với khách mặc định "Khách Booking.com" thì tách ra hồ sơ riêng
      if (existing.guest.fullName === DEFAULT_OTA_GUEST_NAME) {
        const createdGuest = await tx.guest.create({
          data: {
            fullName: cleanName,
            phone: cleanPhone,
            email: cleanEmail,
            idNumber: cleanIdNumber,
            idImageUrl: cleanIdImageUrl,
            nationality: cleanNationality,
            notes: cleanNotes,
          },
          select: { id: true },
        });
        nextGuestId = createdGuest.id;
      } else {
        await tx.guest.update({
          where: { id: existing.guestId },
          data: {
            fullName: cleanName,
            phone: cleanPhone,
            email: cleanEmail,
            idNumber: cleanIdNumber,
            idImageUrl: cleanIdImageUrl,
            nationality: cleanNationality,
            notes: cleanNotes,
          },
        });
      }
    }

    const paymentAmount =
      input.checkInPayment && input.checkInPayment.amount > 0
        ? input.checkInPayment.amount
        : 0;

    if (paymentAmount > 0 && input.checkInPayment) {
      await tx.payment.create({
        data: {
          bookingId: existing.id,
          amount: paymentAmount,
          method: input.checkInPayment.method,
          note:
            input.checkInPayment.note?.trim() || "Thanh toán khi nhận phòng",
        },
      });
    }

    const updated = await tx.booking.update({
      where: { id: existing.id },
      data: {
        roomId: nextRoomId,
        guestId: nextGuestId,
        checkIn: nextCheckIn,
        checkOut: nextCheckOut,
        adults: input.adults ?? existing.adults,
        children: input.children ?? existing.children,
        roomPrice: nextRoomPrice,
        totalAmount: nextTotalAmount,
        ...(paymentAmount > 0
          ? { paidAmount: { increment: paymentAmount } }
          : {}),
        source: input.source ?? existing.source,
        status: nextStatus,
        notes: input.notes !== undefined ? input.notes : existing.notes,
      },
      include: bookingDetailInclude,
    });

    // Tự động chuyển trạng thái phòng sang Chưa dọn (DIRTY) khi trả phòng
    if (
      existing.status !== BookingStatus.CHECKED_OUT &&
      nextStatus === BookingStatus.CHECKED_OUT
    ) {
      await tx.room.update({
        where: { id: nextRoomId },
        data: { housekeepingStatus: HousekeepingStatus.DIRTY },
      });
      updated.room.housekeepingStatus = HousekeepingStatus.DIRTY;
    }

    return updated;
  });
}

export async function getBookingById(id: string) {
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: bookingDetailInclude,
  });

  if (!booking) {
    throw new BookingError("Không tìm thấy đơn đặt phòng.", 404);
  }
  return booking;
}

export async function deleteBooking(id: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.booking.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new BookingError("Không tìm thấy đơn đặt phòng.", 404);
    }
    return tx.booking.delete({ where: { id } });
  });
}

export async function addExtraCharge(
  bookingId: string,
  input: { itemName: string; quantity: number; unitPrice: number }
) {
  const lineTotal = input.quantity * input.unitPrice;

  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, totalAmount: true },
    });
    if (!booking) {
      throw new BookingError("Không tìm thấy đơn đặt phòng.", 404);
    }

    await tx.extraCharge.create({
      data: {
        bookingId,
        itemName: input.itemName,
        quantity: input.quantity,
        unitPrice: input.unitPrice,
        totalPrice: lineTotal,
        status: ChargeStatus.PENDING,
      },
    });

    await tx.booking.update({
      where: { id: bookingId },
      data: { totalAmount: { increment: lineTotal } },
    });

    return tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingDetailInclude,
    });
  });
}

async function recalculateBookingTotal(
  tx: Prisma.TransactionClient,
  bookingId: string
) {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    include: { extraCharges: { select: { totalPrice: true, status: true } } },
  });
  if (!booking) return;
  const nights = calculateNights(booking.checkIn, booking.checkOut);
  const extraTotal = booking.extraCharges
    .filter((item) => item.status !== ChargeStatus.VOIDED)
    .reduce((sum, item) => sum + item.totalPrice, 0);
  await tx.booking.update({
    where: { id: bookingId },
    data: { totalAmount: nights * booking.roomPrice + extraTotal },
  });
}

async function recalculateBookingPaidAmount(
  tx: Prisma.TransactionClient,
  bookingId: string
) {
  const agg = await tx.payment.aggregate({
    where: { bookingId },
    _sum: { amount: true },
  });
  await tx.booking.update({
    where: { id: bookingId },
    data: { paidAmount: agg._sum.amount ?? 0 },
  });
}

export async function updateExtraCharge(
  bookingId: string,
  chargeId: string,
  input: {
    itemName?: string;
    quantity?: number;
    unitPrice?: number;
    status?: ChargeStatus;
    voidReason?: string | null;
  }
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.extraCharge.findFirst({
      where: { id: chargeId, bookingId },
    });
    if (!existing) {
      throw new BookingError("Không tìm thấy khoản phụ thu cần sửa.", 404);
    }

    const nextQty = input.quantity ?? existing.quantity;
    const nextUnitPrice = input.unitPrice ?? existing.unitPrice;
    const nextStatus = input.status ?? existing.status;
    await tx.extraCharge.update({
      where: { id: chargeId },
      data: {
        itemName: input.itemName ?? existing.itemName,
        quantity: nextQty,
        unitPrice: nextUnitPrice,
        totalPrice: nextQty * nextUnitPrice,
        status: nextStatus,
        ...(nextStatus === ChargeStatus.SERVED && !existing.servedAt
          ? { servedAt: new Date() }
          : {}),
        ...(input.voidReason !== undefined
          ? { voidReason: input.voidReason || null }
          : {}),
      },
    });

    await recalculateBookingTotal(tx, bookingId);
    return tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingDetailInclude,
    });
  });
}

export async function deleteExtraCharge(bookingId: string, chargeId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.extraCharge.findFirst({
      where: { id: chargeId, bookingId },
      select: { id: true },
    });
    if (!existing) {
      throw new BookingError("Không tìm thấy khoản phụ thu cần xóa.", 404);
    }
    await tx.extraCharge.delete({ where: { id: chargeId } });
    await recalculateBookingTotal(tx, bookingId);
    return tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingDetailInclude,
    });
  });
}

export async function addPayment(
  bookingId: string,
  input: {
    amount: number;
    type?: PaymentType;
    method: PaymentMethod;
    note?: string | null;
  }
) {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { id: true },
    });
    if (!booking) {
      throw new BookingError("Không tìm thấy đơn đặt phòng.", 404);
    }

    await tx.payment.create({
      data: {
        bookingId,
        amount: input.amount,
        type: input.type ?? PaymentType.PAYMENT,
        method: input.method,
        note: input.note || null,
      },
    });

    await recalculateBookingPaidAmount(tx, bookingId);

    return tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingDetailInclude,
    });
  });
}

export async function updatePayment(
  bookingId: string,
  paymentId: string,
  input: {
    amount?: number;
    type?: PaymentType;
    method?: PaymentMethod;
    note?: string | null;
  }
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.payment.findFirst({
      where: { id: paymentId, bookingId },
    });
    if (!existing) {
      throw new BookingError("Không tìm thấy giao dịch thanh toán cần sửa.", 404);
    }

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        amount: input.amount ?? existing.amount,
        type: input.type ?? existing.type,
        method: input.method ?? existing.method,
        note: input.note !== undefined ? input.note || null : existing.note,
      },
    });

    await recalculateBookingPaidAmount(tx, bookingId);
    return tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingDetailInclude,
    });
  });
}

export async function deletePayment(bookingId: string, paymentId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.payment.findFirst({
      where: { id: paymentId, bookingId },
      select: { id: true },
    });
    if (!existing) {
      throw new BookingError("Không tìm thấy giao dịch thanh toán cần xóa.", 404);
    }

    await tx.payment.delete({ where: { id: paymentId } });
    await recalculateBookingPaidAmount(tx, bookingId);
    return tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingDetailInclude,
    });
  });
}

export async function searchGuests(query: string) {
  const q = query.trim();
  if (!q) return [];
  return prisma.guest.findMany({
    where: {
      fullName: { not: DEFAULT_OTA_GUEST_NAME },
      OR: [
        { fullName: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { idNumber: { contains: q, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      idNumber: true,
      nationality: true,
      _count: { select: { bookings: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 8,
  });
}

export async function getCalendarData(params: {
  startDate?: string;
  days?: number;
  zone?: string;
  roomTypeId?: string;
}) {
  const startDate =
    params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)
      ? params.startDate
      : getTodayVnDateString();

  const days =
    params.days === 14 || params.days === 30 ? params.days : 7;

  const endDate = addDaysToDateString(startDate, days);
  const rangeStart = fromZonedTime(`${startDate}T00:00:00`, APP_TIMEZONE);
  const rangeEnd = fromZonedTime(`${endDate}T23:59:59`, APP_TIMEZONE);

  const [allRooms, roomTypes] = await Promise.all([
    prisma.room.findMany({
      include: { roomType: true },
      orderBy: [{ zone: "asc" }, { roomNumber: "asc" }],
    }),
    prisma.roomType.findMany({
      orderBy: { basePrice: "asc" },
    }),
  ]);

  const zones = Array.from(new Set(allRooms.map((r) => r.zone)));

  const filteredRooms = allRooms.filter((room) => {
    if (params.zone && params.zone !== "ALL" && room.zone !== params.zone) {
      return false;
    }
    if (
      params.roomTypeId &&
      params.roomTypeId !== "ALL" &&
      room.roomTypeId !== params.roomTypeId
    ) {
      return false;
    }
    return true;
  });

  const bookings = await prisma.booking.findMany({
    where: {
      roomId: { in: filteredRooms.map((r) => r.id) },
      status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
      checkIn: { lt: rangeEnd },
      checkOut: { gt: rangeStart },
    },
    include: bookingDetailInclude,
    orderBy: { checkIn: "asc" },
  });

  // Tính số phòng trống hôm nay trên tổng số 20 phòng
  const todayStr = getTodayVnDateString();
  const todayStart = fromZonedTime(`${todayStr}T14:00:00`, APP_TIMEZONE);
  const tomorrowStr = addDaysToDateString(todayStr, 1);
  const tomorrowEnd = fromZonedTime(`${tomorrowStr}T12:00:00`, APP_TIMEZONE);

  const occupiedTodayBookings = await prisma.booking.findMany({
    where: {
      status: {
        notIn: [
          BookingStatus.CANCELLED,
          BookingStatus.NO_SHOW,
          BookingStatus.CHECKED_OUT,
        ],
      },
      checkIn: { lt: tomorrowEnd },
      checkOut: { gt: todayStart },
    },
    select: { roomId: true },
  });

  const occupiedRoomIds = new Set(occupiedTodayBookings.map((b) => b.roomId));
  const totalRoomsCount = allRooms.length;
  const availableTodayCount = allRooms.filter(
    (r) =>
      !occupiedRoomIds.has(r.id) &&
      r.housekeepingStatus !== HousekeepingStatus.MAINTENANCE &&
      r.housekeepingStatus !== HousekeepingStatus.OOO
  ).length;

  return {
    startDate,
    days,
    todayStr,
    zones,
    roomTypes,
    rooms: filteredRooms,
    bookings,
    totalRoomsCount,
    availableTodayCount,
  };
}
