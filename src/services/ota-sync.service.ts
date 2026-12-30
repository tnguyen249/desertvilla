import ical, { type VEvent } from "node-ical";
import { createEvents, type EventAttributes } from "ics";
import {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  SyncStatus,
} from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, formatDate } from "@/lib/format";
import { validateSafeIcalUrl } from "@/lib/url-safety";
import {
  BookingError,
  calculateNights,
  toCheckInDateTime,
  toCheckOutDateTime,
} from "@/services/booking.service";

const DEFAULT_OTA_GUEST_NAME = "Khách Booking.com";

/**
 * Ràng buộc và làm tròn giá tiền đồng bộ từ OTA/Booking.com theo hàng chục (bội số của 10 ₫),
 * tránh sai số lẻ ở hàng đơn vị.
 */
export function roundToTens(amount: number): number {
  return Math.round(amount / 10) * 10;
}

export const bookingEmailWebhookSchema = z.object({
  externalId: z.string().trim().min(1, "Thiếu mã externalId."),
  guestName: z.string().trim().min(1, "Thiếu tên khách lưu trú.").optional(),
  roomTypeName: z.string().trim().min(1, "Thiếu tên hạng phòng.").optional(),
  checkIn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày checkIn phải có dạng YYYY-MM-DD.")
    .optional(),
  checkOut: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày checkOut phải có dạng YYYY-MM-DD.")
    .optional(),
  totalAmount: z.coerce
    .number()
    .finite("Tổng tiền không hợp lệ.")
    .int("Tổng tiền phải là số nguyên.")
    .min(0, "Tổng tiền không được âm.")
    .transform((value) => roundToTens(value))
    .optional(),
  action: z.enum(["NEW", "CANCEL"]),
});

export type BookingEmailWebhookPayload = z.infer<
  typeof bookingEmailWebhookSchema
>;

/**
 * Chuyển đổi Date từ VEVENT của node-ical sang chuỗi YYYY-MM-DD an toàn,
 * tránh lệch ±1 ngày do chênh lệch múi giờ UTC.
 */
function extractIcalDateString(value: unknown): string | null {
  if (!value) return null;

  if (typeof value === "string") {
    const compact = value.replace(/[^0-9]/g, "");
    if (compact.length >= 8) {
      return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
    }
    return null;
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const maybeDateWithFlag = value as Date & {
      dateOnly?: boolean;
      tz?: string;
    };

    if (maybeDateWithFlag.dateOnly) {
      const y = value.getFullYear();
      const m = String(value.getMonth() + 1).padStart(2, "0");
      const d = String(value.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    // Nếu là timestamp UTC 00:00:00Z thì lấy trực tiếp phần ngày UTC để tránh tụt ngày
    if (
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0
    ) {
      return value.toISOString().slice(0, 10);
    }

    return formatInTimeZone(value, APP_TIMEZONE, "yyyy-MM-dd");
  }

  return null;
}

function generateOtaBookingCode(prefix = "OTA"): string {
  const datePart = formatInTimeZone(new Date(), APP_TIMEZONE, "yyMMdd");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `DV-${prefix}-${datePart}-${rand}`;
}

function toIcsDateArray(date: Date): [number, number, number] {
  const str = formatInTimeZone(date, APP_TIMEZONE, "yyyy-MM-dd");
  const [y, m, d] = str.split("-").map(Number);
  return [y, m, d];
}

/**
 * 1A. Xuất lịch phòng dưới dạng file .ics chuẩn DATE (YYYYMMDD) theo múi giờ Asia/Ho_Chi_Minh.
 * Chỉ xuất các đơn có trạng thái CONFIRMED hoặc CHECKED_IN.
 */
export async function exportRoomIcal(roomId: string, token: string) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: {
      roomType: true,
      bookings: {
        where: {
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN] },
        },
        include: { guest: true },
        orderBy: { checkIn: "asc" },
      },
    },
  });

  if (!room || room.icalExportToken !== token) {
    throw new BookingError(
      "Liên kết xuất iCal không hợp lệ hoặc đã hết hạn.",
      404
    );
  }

  if (room.bookings.length === 0) {
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//DesertVilla//Hotel Calendar//VI",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      `X-WR-CALNAME:DesertVilla - Phòng ${room.roomNumber}`,
      `X-WR-TIMEZONE:${APP_TIMEZONE}`,
      "END:VCALENDAR",
    ].join("\r\n");
  }

  const events: EventAttributes[] = room.bookings.map((booking) => ({
    uid: booking.externalId ?? `${booking.bookingCode}@desertvilla.vn`,
    title: `DesertVilla ${room.roomNumber} - Đã đặt (${booking.bookingCode})`,
    description: `Phòng ${room.roomNumber} (${room.roomType.name}) - Mã đơn: ${booking.bookingCode}`,
    start: toIcsDateArray(booking.checkIn),
    end: toIcsDateArray(booking.checkOut),
    startInputType: "utc",
    endInputType: "utc",
    status: "CONFIRMED",
    busyStatus: "BUSY",
  }));

  const { error, value } = createEvents(events, {
    productId: "-//DesertVilla//Hotel Calendar//VI",
    calName: `DesertVilla - Phòng ${room.roomNumber}`,
  });

  if (error || !value) {
    throw new BookingError("Không thể tạo nội dung iCal cho phòng này.", 500);
  }

  return value;
}

export interface RoomSyncResult {
  roomId: string;
  roomNumber: string;
  created: number;
  updated: number;
  cancelled: number;
  alerts: number;
  error?: string;
}

/**
 * 1B. Đồng bộ iCal nhập vào (Import) cho 1 phòng cụ thể.
 */
export async function syncRoomIcal(roomId: string): Promise<RoomSyncResult> {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: { roomType: true },
  });

  if (!room) {
    throw new BookingError("Không tìm thấy phòng cần đồng bộ.", 404);
  }

  if (!room.icalImportUrl || room.icalImportUrl.trim() === "") {
    return {
      roomId: room.id,
      roomNumber: room.roomNumber,
      created: 0,
      updated: 0,
      cancelled: 0,
      alerts: 0,
    };
  }

  const result: RoomSyncResult = {
    roomId: room.id,
    roomNumber: room.roomNumber,
    created: 0,
    updated: 0,
    cancelled: 0,
    alerts: 0,
  };

  try {
    const safeCheck = validateSafeIcalUrl(room.icalImportUrl.trim());
    if (!safeCheck.ok) {
      throw new Error(safeCheck.message ?? "Liên kết iCal không an toàn (chặn SSRF).");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(room.icalImportUrl.trim(), {
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} khi tải file .ics`);
    }

    const icsText = await response.text();
    const parsed = ical.parseICS(icsText);

    const activeEvents: Array<{
      uid: string;
      startStr: string;
      endStr: string;
      summary: string;
    }> = [];

    for (const entry of Object.values(parsed)) {
      if (!entry || entry.type !== "VEVENT") continue;
      const ev = entry as VEvent;
      if (!ev.uid) continue;

      const startStr = extractIcalDateString(ev.start);
      const endStr = extractIcalDateString(ev.end);
      if (!startStr || !endStr || startStr >= endStr) continue;

      activeEvents.push({
        uid: String(ev.uid).trim(),
        startStr,
        endStr,
        summary: typeof ev.summary === "string" ? ev.summary.trim() : "",
      });
    }

    const activeUids = new Set(activeEvents.map((e) => e.uid));

    // Lấy hoặc tạo khách mặc định "Khách Booking.com"
    let defaultGuest = await prisma.guest.findFirst({
      where: { fullName: DEFAULT_OTA_GUEST_NAME },
      select: { id: true },
    });
    if (!defaultGuest) {
      defaultGuest = await prisma.guest.create({
        data: {
          fullName: DEFAULT_OTA_GUEST_NAME,
          nationality: "Chưa rõ",
          notes: "Hồ sơ khách mặc định tạo tự động từ đồng bộ iCal.",
        },
        select: { id: true },
      });
    }

    // Xử lý từng sự kiện trong file .ics
    for (const ev of activeEvents) {
      const checkIn = toCheckInDateTime(ev.startStr);
      const checkOut = toCheckOutDateTime(ev.endStr);

      const existing = await prisma.booking.findUnique({
        where: { externalId: ev.uid },
        include: { guest: true },
      });

      if (existing) {
        // Nếu ngày hoặc phòng thay đổi, cập nhật an toàn
        const existingInStr = formatInTimeZone(
          existing.checkIn,
          APP_TIMEZONE,
          "yyyy-MM-dd"
        );
        const existingOutStr = formatInTimeZone(
          existing.checkOut,
          APP_TIMEZONE,
          "yyyy-MM-dd"
        );

        if (
          existingInStr !== ev.startStr ||
          existingOutStr !== ev.endStr ||
          existing.status === BookingStatus.CANCELLED
        ) {
          const conflict = await prisma.booking.findFirst({
            where: {
              id: { not: existing.id },
              roomId: room.id,
              status: {
                notIn: [
                  BookingStatus.CANCELLED,
                  BookingStatus.NO_SHOW,
                  BookingStatus.CHECKED_OUT,
                ],
              },
              checkIn: { lt: checkOut },
              checkOut: { gt: checkIn },
            },
            include: { guest: { select: { fullName: true } } },
          });

          if (conflict) {
            result.alerts += 1;
            await prisma.syncLog.create({
              data: {
                roomId: room.id,
                source: "BOOKING_COM_ICAL",
                status: SyncStatus.OVERBOOKING_ALERT,
                message: `Cảnh báo đặt trùng phòng ${room.roomNumber} (${formatDate(checkIn)} → ${formatDate(checkOut)}) với đơn ${conflict.bookingCode} (${conflict.guest.fullName}). UID: ${ev.uid}`,
              },
            });
          } else {
            const nights = calculateNights(checkIn, checkOut);
            const nextRoomPrice = roundToTens(existing.roomPrice);
            await prisma.booking.update({
              where: { id: existing.id },
              data: {
                checkIn,
                checkOut,
                status:
                  existing.status === BookingStatus.CANCELLED
                    ? BookingStatus.CONFIRMED
                    : existing.status,
                roomPrice:
                  existing.source === BookingSource.BOOKING_COM
                    ? nextRoomPrice
                    : existing.roomPrice,
                totalAmount:
                  existing.source === BookingSource.BOOKING_COM
                    ? nights * nextRoomPrice
                    : existing.totalAmount,
              },
            });
            result.updated += 1;
          }
        }
        continue;
      }

      // Chưa có externalId -> Kiểm tra trùng lịch trong transaction trước khi tạo mới
      const outcome = await prisma.$transaction(async (tx) => {
        const conflict = await tx.booking.findFirst({
          where: {
            roomId: room.id,
            status: {
              notIn: [
                BookingStatus.CANCELLED,
                BookingStatus.NO_SHOW,
                BookingStatus.CHECKED_OUT,
              ],
            },
            checkIn: { lt: checkOut },
            checkOut: { gt: checkIn },
          },
          include: { guest: { select: { fullName: true } } },
        });

        if (conflict) {
          await tx.syncLog.create({
            data: {
              roomId: room.id,
              source: "BOOKING_COM_ICAL",
              status: SyncStatus.OVERBOOKING_ALERT,
              message: `Cảnh báo đặt trùng phòng ${room.roomNumber} (${formatDate(checkIn)} → ${formatDate(checkOut)}) từ Booking.com bị trùng với đơn ${conflict.bookingCode} (${conflict.guest.fullName}). Hệ thống không ghi đè.`,
            },
          });
          return "ALERT" as const;
        }

        const nights = calculateNights(checkIn, checkOut);
        const syncedRoomPrice = roundToTens(room.roomType.basePrice);
        await tx.booking.create({
          data: {
            bookingCode: generateOtaBookingCode("ICAL"),
            roomId: room.id,
            guestId: defaultGuest.id,
            checkIn,
            checkOut,
            adults: Math.min(2, room.roomType.maxGuests),
            children: 0,
            roomPrice: syncedRoomPrice,
            totalAmount: nights * syncedRoomPrice,
            paidAmount: 0,
            source: BookingSource.BOOKING_COM,
            status: BookingStatus.CONFIRMED,
            externalId: ev.uid,
            notes: ev.summary
              ? `Đồng bộ tự động từ iCal: ${ev.summary}`
              : "Đồng bộ tự động từ iCal Booking.com",
          },
        });
        return "CREATED" as const;
      });

      if (outcome === "ALERT") {
        result.alerts += 1;
      } else {
        result.created += 1;
      }
    }

    // Đơn Booking.com (có externalId) bị mất trên file .ics -> chuyển CANCELLED
    const localOtaBookings = await prisma.booking.findMany({
      where: {
        roomId: room.id,
        source: BookingSource.BOOKING_COM,
        status: BookingStatus.CONFIRMED,
        externalId: { not: null },
      },
      select: { id: true, externalId: true, bookingCode: true },
    });

    for (const local of localOtaBookings) {
      if (local.externalId && !activeUids.has(local.externalId)) {
        await prisma.booking.update({
          where: { id: local.id },
          data: { status: BookingStatus.CANCELLED },
        });
        result.cancelled += 1;
      }
    }

    await prisma.syncLog.create({
      data: {
        roomId: room.id,
        source: "BOOKING_COM_ICAL",
        status: result.alerts > 0 ? SyncStatus.OVERBOOKING_ALERT : SyncStatus.SUCCESS,
        message: `Đồng bộ phòng ${room.roomNumber}: tạo mới ${result.created}, cập nhật ${result.updated}, hủy ${result.cancelled}, cảnh báo trùng ${result.alerts}.`,
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Lỗi không xác định khi đồng bộ iCal";
    result.error = msg;
    await prisma.syncLog.create({
      data: {
        roomId: room.id,
        source: "BOOKING_COM_ICAL",
        status: SyncStatus.ERROR,
        message: `Lỗi đồng bộ phòng ${room.roomNumber}: ${msg}`,
      },
    });
  }

  return result;
}

/**
 * Đồng bộ iCal cho toàn bộ phòng đã cấu hình (cả icalImportUrl cũ lẫn nhiều kênh RoomIcalFeed mới).
 */
export async function syncAllRoomsIcal() {
  const rooms = await prisma.room.findMany({
    include: {
      roomType: true,
      icalFeeds: { where: { isActive: true } },
    },
    orderBy: { roomNumber: "asc" },
  });

  const configuredRooms = rooms.filter(
    (r) =>
      (r.icalImportUrl && r.icalImportUrl.trim() !== "") ||
      r.icalFeeds.length > 0
  );

  const results: RoomSyncResult[] = [];
  for (const room of configuredRooms) {
    if (room.icalImportUrl && room.icalImportUrl.trim() !== "") {
      const res = await syncRoomIcal(room.id);
      results.push(res);
    }

    for (const feed of room.icalFeeds) {
      const feedResult = await syncRoomIcalFeed(room, feed);
      results.push(feedResult);
    }
  }

  const summary = results.reduce(
    (acc, r) => ({
      syncedRooms: acc.syncedRooms + 1,
      created: acc.created + r.created,
      updated: acc.updated + r.updated,
      cancelled: acc.cancelled + r.cancelled,
      alerts: acc.alerts + r.alerts,
      errors: acc.errors + (r.error ? 1 : 0),
    }),
    { syncedRooms: 0, created: 0, updated: 0, cancelled: 0, alerts: 0, errors: 0 }
  );

  return { summary, results };
}

async function syncRoomIcalFeed(
  room: {
    id: string;
    roomNumber: string;
    roomType: { basePrice: number; maxGuests: number };
  },
  feed: {
    id: string;
    channel: "BOOKING_COM" | "AGODA" | "AIRBNB" | "OTHER";
    label: string | null;
    url: string;
  }
): Promise<RoomSyncResult> {
  const result: RoomSyncResult = {
    roomId: room.id,
    roomNumber: room.roomNumber,
    created: 0,
    updated: 0,
    cancelled: 0,
    alerts: 0,
  };

  const sourceTag = `${feed.channel}_ICAL`;
  const bookingSource: BookingSource =
    feed.channel === "AGODA" ? BookingSource.AGODA : BookingSource.BOOKING_COM;

  try {
    const safeCheck = validateSafeIcalUrl(feed.url.trim());
    if (!safeCheck.ok) {
      throw new Error(safeCheck.message ?? "Liên kết iCal không an toàn (chặn SSRF).");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(feed.url.trim(), {
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} khi tải file .ics`);
    }

    const icsText = await response.text();
    const parsed = ical.parseICS(icsText);

    const activeEvents: Array<{
      uid: string;
      startStr: string;
      endStr: string;
      summary: string;
    }> = [];

    for (const entry of Object.values(parsed)) {
      if (!entry || entry.type !== "VEVENT") continue;
      const ev = entry as VEvent;
      if (!ev.uid) continue;
      const startStr = extractIcalDateString(ev.start);
      const endStr = extractIcalDateString(ev.end);
      if (!startStr || !endStr || startStr >= endStr) continue;
      activeEvents.push({
        uid: `${feed.channel}:${String(ev.uid).trim()}`,
        startStr,
        endStr,
        summary: typeof ev.summary === "string" ? ev.summary.trim() : "",
      });
    }

    const guestLabel =
      feed.channel === "AGODA"
        ? "Khách Agoda"
        : feed.channel === "AIRBNB"
          ? "Khách Airbnb"
          : DEFAULT_OTA_GUEST_NAME;

    let defaultGuest = await prisma.guest.findFirst({
      where: { fullName: guestLabel },
      select: { id: true },
    });
    if (!defaultGuest) {
      defaultGuest = await prisma.guest.create({
        data: { fullName: guestLabel, nationality: "Chưa rõ" },
        select: { id: true },
      });
    }

    for (const ev of activeEvents) {
      const checkIn = toCheckInDateTime(ev.startStr);
      const checkOut = toCheckOutDateTime(ev.endStr);

      const existing = await prisma.booking.findUnique({
        where: { externalId: ev.uid },
      });
      if (existing) continue;

      const outcome = await prisma.$transaction(async (tx) => {
        const conflict = await tx.booking.findFirst({
          where: {
            roomId: room.id,
            status: {
              notIn: [
                BookingStatus.CANCELLED,
                BookingStatus.NO_SHOW,
                BookingStatus.CHECKED_OUT,
              ],
            },
            checkIn: { lt: checkOut },
            checkOut: { gt: checkIn },
          },
          include: { guest: { select: { fullName: true } } },
        });
        if (conflict) {
          await tx.syncLog.create({
            data: {
              roomId: room.id,
              source: sourceTag,
              status: SyncStatus.OVERBOOKING_ALERT,
              message: `Cảnh báo đặt trùng (${feed.channel}) phòng ${room.roomNumber} (${formatDate(checkIn)} → ${formatDate(checkOut)}) với đơn ${conflict.bookingCode}.`,
            },
          });
          return "ALERT" as const;
        }
        const nights = calculateNights(checkIn, checkOut);
        const syncedRoomPrice = roundToTens(room.roomType.basePrice);
        await tx.booking.create({
          data: {
            bookingCode: generateOtaBookingCode("OTA"),
            roomId: room.id,
            guestId: defaultGuest.id,
            checkIn,
            checkOut,
            adults: Math.min(2, room.roomType.maxGuests),
            children: 0,
            roomPrice: syncedRoomPrice,
            totalAmount: nights * syncedRoomPrice,
            paidAmount: 0,
            source: bookingSource,
            status: BookingStatus.CONFIRMED,
            externalId: ev.uid,
            notes: `Đồng bộ tự động từ ${feed.channel}${feed.label ? ` (${feed.label})` : ""}`,
          },
        });
        return "CREATED" as const;
      });

      if (outcome === "ALERT") result.alerts += 1;
      else result.created += 1;
    }

    const finalStatus =
      result.alerts > 0 ? SyncStatus.OVERBOOKING_ALERT : SyncStatus.SUCCESS;

    await Promise.all([
      prisma.roomIcalFeed.update({
        where: { id: feed.id },
        data: { lastSyncedAt: new Date(), lastStatus: finalStatus },
      }),
      prisma.syncLog.create({
        data: {
          roomId: room.id,
          source: sourceTag,
          status: finalStatus,
          message: `Đồng bộ ${feed.channel} phòng ${room.roomNumber}: tạo mới ${result.created}, cảnh báo trùng ${result.alerts}.`,
        },
      }),
    ]);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Lỗi không xác định khi đồng bộ iCal";
    result.error = msg;
    await Promise.all([
      prisma.roomIcalFeed.update({
        where: { id: feed.id },
        data: { lastSyncedAt: new Date(), lastStatus: SyncStatus.ERROR },
      }),
      prisma.syncLog.create({
        data: {
          roomId: room.id,
          source: sourceTag,
          status: SyncStatus.ERROR,
          message: `Lỗi đồng bộ ${feed.channel} phòng ${room.roomNumber}: ${msg}`,
        },
      }),
    ]);
  }

  return result;
}

/**
 * 2. Xử lý Webhook nhận đơn tức thì từ email Booking.com.
 */
export async function processBookingEmailWebhook(
  payload: BookingEmailWebhookPayload
) {
  if (payload.action === "CANCEL") {
    const existing = await prisma.booking.findUnique({
      where: { externalId: payload.externalId },
      include: { room: { select: { id: true, roomNumber: true } } },
    });

    if (!existing) {
      await prisma.syncLog.create({
        data: {
          source: "BOOKING_EMAIL_WEBHOOK",
          status: SyncStatus.ERROR,
          message: `Nhận webhook HỦY cho mã ${payload.externalId} nhưng không tìm thấy đơn tương ứng.`,
        },
      });
      throw new BookingError(
        `Không tìm thấy đơn đặt phòng với externalId: ${payload.externalId}`,
        404
      );
    }

    const cancelled = await prisma.booking.update({
      where: { id: existing.id },
      data: { status: BookingStatus.CANCELLED },
    });

    await prisma.syncLog.create({
      data: {
        roomId: existing.room.id,
        source: "BOOKING_EMAIL_WEBHOOK",
        status: SyncStatus.SUCCESS,
        message: `Đã hủy đơn ${existing.bookingCode} (phòng ${existing.room.roomNumber}) từ Webhook email.`,
      },
    });

    return { action: "CANCELLED", booking: cancelled };
  }

  // action === "NEW"
  if (!payload.checkIn || !payload.checkOut || !payload.roomTypeName) {
    throw new BookingError(
      "Với hành động NEW, bắt buộc có roomTypeName, checkIn và checkOut.",
      400
    );
  }

  const checkIn = toCheckInDateTime(payload.checkIn);
  const checkOut = toCheckOutDateTime(payload.checkOut);
  if (checkIn >= checkOut) {
    throw new BookingError("Ngày trả phòng phải sau ngày nhận phòng.", 400);
  }

  const nights = calculateNights(checkIn, checkOut);

  return prisma.$transaction(async (tx) => {
    // Nếu externalId đã tồn tại (do iCal kéo về trước) -> cập nhật bổ sung tên khách & giá tiền
    const existing = await tx.booking.findUnique({
      where: { externalId: payload.externalId },
      include: { guest: true, room: true },
    });

    if (existing) {
      if (payload.guestName && payload.guestName.trim() !== "") {
        if (existing.guest.fullName === DEFAULT_OTA_GUEST_NAME) {
          // Tạo hồ sơ khách riêng để không đổi tên khách mặc định dùng chung cho đơn khác
          const newGuest = await tx.guest.create({
            data: {
              fullName: payload.guestName.trim(),
              nationality: "Chưa rõ",
            },
          });
          await tx.booking.update({
            where: { id: existing.id },
            data: { guestId: newGuest.id },
          });
        } else {
          await tx.guest.update({
            where: { id: existing.guestId },
            data: { fullName: payload.guestName.trim() },
          });
        }
      }

      const nextTotal =
        payload.totalAmount !== undefined
          ? roundToTens(payload.totalAmount)
          : existing.totalAmount;
      const nextRoomPrice =
        payload.totalAmount !== undefined
          ? roundToTens(nextTotal / nights)
          : existing.roomPrice;

      const updated = await tx.booking.update({
        where: { id: existing.id },
        data: {
          totalAmount: nextTotal,
          roomPrice: nextRoomPrice,
        },
        include: { guest: true, room: true },
      });

      await tx.syncLog.create({
        data: {
          roomId: existing.roomId,
          source: "BOOKING_EMAIL_WEBHOOK",
          status: SyncStatus.SUCCESS,
          message: `Đã bổ sung thông tin khách (${payload.guestName ?? existing.guest.fullName}) và tổng tiền cho đơn ${existing.bookingCode} (trùng externalId từ iCal).`,
        },
      });

      return { action: "UPDATED_EXISTING", booking: updated };
    }

    // Chưa có -> tìm 1 phòng trống thuộc roomTypeName
    const candidateRooms = await tx.room.findMany({
      where: {
        housekeepingStatus: {
          notIn: [HousekeepingStatus.MAINTENANCE, HousekeepingStatus.OOO],
        },
        roomType: {
          name: { equals: payload.roomTypeName, mode: "insensitive" },
        },
      },
      include: { roomType: true },
      orderBy: { roomNumber: "asc" },
    });

    if (candidateRooms.length === 0) {
      throw new BookingError(
        `Không tìm thấy hạng phòng phù hợp: ${payload.roomTypeName}`,
        404
      );
    }

    let selectedRoom: (typeof candidateRooms)[number] | null = null;

    for (const room of candidateRooms) {
      const conflict = await tx.booking.findFirst({
        where: {
          roomId: room.id,
          status: {
            notIn: [
              BookingStatus.CANCELLED,
              BookingStatus.NO_SHOW,
              BookingStatus.CHECKED_OUT,
            ],
          },
          checkIn: { lt: checkOut },
          checkOut: { gt: checkIn },
        },
        select: { id: true },
      });

      if (!conflict) {
        selectedRoom = room;
        break;
      }
    }

    if (!selectedRoom) {
      await tx.syncLog.create({
        data: {
          source: "BOOKING_EMAIL_WEBHOOK",
          status: SyncStatus.OVERBOOKING_ALERT,
          message: `Không còn phòng trống hạng ${payload.roomTypeName} cho đơn ${payload.externalId} (${formatDate(checkIn)} → ${formatDate(checkOut)}).`,
        },
      });
      throw new BookingError(
        `Hết phòng trống hạng ${payload.roomTypeName} từ ${formatDate(checkIn)} đến ${formatDate(checkOut)}.`,
        409
      );
    }

    const guest = await tx.guest.create({
      data: {
        fullName: payload.guestName?.trim() || DEFAULT_OTA_GUEST_NAME,
        nationality: "Chưa rõ",
      },
    });

    const totalAmount =
      payload.totalAmount !== undefined
        ? roundToTens(payload.totalAmount)
        : nights * roundToTens(selectedRoom.roomType.basePrice);
    const roomPrice = roundToTens(totalAmount / nights);

    const created = await tx.booking.create({
      data: {
        bookingCode: generateOtaBookingCode("EML"),
        roomId: selectedRoom.id,
        guestId: guest.id,
        checkIn,
        checkOut,
        adults: Math.min(2, selectedRoom.roomType.maxGuests),
        children: 0,
        roomPrice,
        totalAmount,
        paidAmount: 0,
        source: BookingSource.BOOKING_COM,
        status: BookingStatus.CONFIRMED,
        externalId: payload.externalId,
        notes: "Nhận tự động từ Webhook email Booking.com.",
      },
      include: { guest: true, room: true },
    });

    await tx.syncLog.create({
      data: {
        roomId: selectedRoom.id,
        source: "BOOKING_EMAIL_WEBHOOK",
        status: SyncStatus.SUCCESS,
        message: `Tạo mới đơn ${created.bookingCode} tại phòng ${selectedRoom.roomNumber} cho khách ${guest.fullName}.`,
      },
    });

    return { action: "CREATED", booking: created };
  });
}
