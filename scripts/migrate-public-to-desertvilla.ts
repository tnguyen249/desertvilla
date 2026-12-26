/**
 * Script chuyển đổi dữ liệu 1 lần an toàn & lũy đẳng (idempotent) từ schema cũ `public` -> schema mới `desertvilla`.
 * Mặc định chạy chế độ DRY-RUN (chỉ kiểm tra, đối chiếu cột và thống kê, KHÔNG ghi dữ liệu).
 *
 * Cách dùng:
 *   npx tsx scripts/migrate-public-to-desertvilla.ts          # Kiểm tra (dry-run)
 *   npx tsx scripts/migrate-public-to-desertvilla.ts --apply  # Thực thi chuyển dữ liệu sang schema desertvilla
 */

import {
  BookingSource,
  BookingStatus,
  CashDirection,
  HousekeepingStatus,
  PaymentMethod,
  PrismaClient,
} from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";

const APPLY = process.argv.includes("--apply");
const APP_TIMEZONE = "Asia/Ho_Chi_Minh";
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL || process.env.DATABASE_URL,
    },
  },
});

function toDateOnlyString(value: Date | string | null | undefined): string {
  if (!value) {
    return new Date().toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function diffDays(startStr: string, endStr: string): number {
  const [sy, sm, sd] = startStr.split("-").map(Number);
  const [ey, em, ed] = endStr.split("-").map(Number);
  return Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) /
      (1000 * 60 * 60 * 24)
  );
}

function mapRoomStatus(raw: string | null | undefined): HousekeepingStatus {
  const normalized = (raw ?? "").trim().toLowerCase();
  if (normalized === "cleaning" || normalized === "dirty") {
    return HousekeepingStatus.DIRTY;
  }
  if (normalized === "maintenance") {
    return HousekeepingStatus.MAINTENANCE;
  }
  if (normalized === "inspecting") {
    return HousekeepingStatus.INSPECTING;
  }
  return HousekeepingStatus.CLEAN;
}

function deriveZone(
  roomTypeName: string,
  floor: number | null | undefined
): string {
  const lower = roomTypeName.toLowerCase();
  if (lower.includes("hồ")) return "Dãy Hồ Bơi";
  if (lower.includes("vườn")) return "Dãy Vườn";
  if (lower.includes("gia đình")) return "Khu Gia Đình";
  if (floor && floor > 0) return `Tầng ${floor}`;
  return "Khu Chính";
}

function mapBookingStatus(raw: string | null | undefined): BookingStatus {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "checked_in":
      return BookingStatus.CHECKED_IN;
    case "checked_out":
      return BookingStatus.CHECKED_OUT;
    case "cancelled":
    case "canceled":
      return BookingStatus.CANCELLED;
    case "no_show":
      return BookingStatus.NO_SHOW;
    case "confirmed":
    default:
      return BookingStatus.CONFIRMED;
  }
}

function mapPaymentMethod(raw: string | null | undefined): PaymentMethod {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "transfer":
    case "bank_transfer":
    case "chuyển khoản":
      return PaymentMethod.BANK_TRANSFER;
    case "card":
    case "thẻ":
      return PaymentMethod.CARD;
    case "ota":
    case "ota_collect":
      return PaymentMethod.OTA_COLLECT;
    case "cash":
    case "tiền mặt":
    default:
      return PaymentMethod.CASH;
  }
}

async function main() {
  console.log(
    APPLY
      ? "🚀 CHẾ ĐỘ THỰC THI (--apply): Đang chuyển dữ liệu từ schema `public` sang `desertvilla` (lũy đẳng, không đụng dữ liệu `public`)."
      : "🔍 CHẾ ĐỘ DRY-RUN: Chỉ kiểm tra ánh xạ cột & thống kê dữ liệu nguồn (KHÔNG ghi DB)."
  );

  // 1. Đọc toàn bộ dữ liệu nguồn từ schema `public` tuần tự để an toàn ngay cả khi connection_limit=1
  const legacyRoomTypes = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      name: string;
      description: string | null;
      base_price: string | number | null;
      max_occupancy: number | null;
    }>
  >(
    `SELECT id::text, name, description, base_price, max_occupancy FROM public.room_types ORDER BY name ASC`
  );
  const legacyRooms = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      room_number: string;
      room_type_id: string;
      floor: number | null;
      status: string | null;
      notes: string | null;
    }>
  >(
    `SELECT id::text, room_number, room_type_id::text, floor, status, notes FROM public.rooms ORDER BY room_number ASC`
  );
  const legacyGuests = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      full_name: string | null;
      email: string | null;
      phone: string | null;
      id_number: string | null;
      nationality: string | null;
      notes: string | null;
    }>
  >(
    `SELECT id::text, full_name, email, phone, id_number, nationality, notes FROM public.guests ORDER BY created_at ASC`
  );
  const legacyBookings = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      booking_code: string | null;
      guest_id: string;
      room_id: string;
      check_in_date: Date | string;
      check_out_date: Date | string;
      num_guests: number | null;
      status: string | null;
      total_amount: string | number | null;
      paid_amount: string | number | null;
      notes: string | null;
    }>
  >(
    `SELECT id::text, booking_code, guest_id::text, room_id::text, check_in_date, check_out_date, num_guests, status, total_amount, paid_amount, notes FROM public.bookings ORDER BY created_at ASC`
  );
  const legacyPayments = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      booking_id: string;
      amount: string | number | null;
      payment_method: string | null;
      payment_date: Date | string | null;
      notes: string | null;
    }>
  >(
    `SELECT id::text, booking_id::text, amount, payment_method, payment_date, notes FROM public.payments ORDER BY created_at ASC`
  );
  const legacyRevenues = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      received_date: Date | string | null;
      item_name: string | null;
      customer_name: string | null;
      duration: string | null;
      amount: string | number | null;
      receiver: string | null;
      payment_method: string | null;
      notes: string | null;
    }>
  >(
    `SELECT id::text, received_date, item_name, customer_name, duration, amount, receiver, payment_method, notes FROM public.revenue_entries ORDER BY received_date ASC`
  );
  const legacyExpenses = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      expense_date: Date | string | null;
      expense_type: string | null;
      amount: string | number | null;
      payer: string | null;
      notes: string | null;
    }>
  >(
    `SELECT id::text, expense_date, expense_type, amount, payer, notes FROM public.expense_entries ORDER BY expense_date ASC`
  );

  console.log("\n📊 Thống kê dữ liệu nguồn đã xác minh cấu trúc cột (schema public):");
  console.log(`  - room_types      : ${legacyRoomTypes.length} dòng (cột max_occupancy -> maxGuests)`);
  console.log(`  - rooms           : ${legacyRooms.length} dòng`);
  console.log(`  - guests          : ${legacyGuests.length} dòng`);
  console.log(`  - bookings        : ${legacyBookings.length} dòng`);
  console.log(`  - payments        : ${legacyPayments.length} dòng`);
  console.log(`  - revenue_entries : ${legacyRevenues.length} dòng -> cash_transactions (INCOME)`);
  console.log(`  - expense_entries : ${legacyExpenses.length} dòng -> cash_transactions (EXPENSE)`);

  if (!APPLY) {
    console.log("\n🔎 Chi tiết 6 hạng phòng nguồn:");
    for (const rt of legacyRoomTypes) {
      console.log(
        `  • ${rt.name}: ${Math.round(Number(rt.base_price ?? 0)).toLocaleString("vi-VN")} ₫ / tối đa ${rt.max_occupancy ?? 2} khách`
      );
    }
    console.log(
      "\n✅ Dry-run thành công 100%! Mọi truy vấn cột trên `public` đều khớp."
    );
    console.log(
      "👉 Khi đã sẵn sàng đổ dữ liệu thật sang schema `desertvilla`, chạy:"
    );
    console.log("   npx tsx scripts/migrate-public-to-desertvilla.ts --apply");
    return;
  }

  // ==========================================
  // THỰC THI CHUYỂN ĐỔI (--apply)
  // ==========================================

  // 1. Hạng phòng (room_types)
  const roomTypeIdMap = new Map<string, { id: string; name: string }>();
  for (const rt of legacyRoomTypes) {
    if (!rt.name) continue;
    const saved = await prisma.roomType.upsert({
      where: { name: rt.name.trim() },
      update: {
        basePrice: Math.max(0, Math.round(Number(rt.base_price ?? 650000))),
        maxGuests: Math.max(1, Number(rt.max_occupancy ?? 2)),
        description: rt.description ?? null,
      },
      create: {
        name: rt.name.trim(),
        basePrice: Math.max(0, Math.round(Number(rt.base_price ?? 650000))),
        maxGuests: Math.max(1, Number(rt.max_occupancy ?? 2)),
        description: rt.description ?? null,
      },
      select: { id: true, name: true },
    });
    roomTypeIdMap.set(rt.id, saved);
  }
  console.log(`✅ [1/6] Đã đồng bộ ${roomTypeIdMap.size} hạng phòng.`);

  // 2. Phòng (rooms)
  const roomIdMap = new Map<string, string>();
  for (const room of legacyRooms) {
    const mappedType = roomTypeIdMap.get(room.room_type_id);
    if (!mappedType) continue;
    const zone = deriveZone(mappedType.name, room.floor);
    const saved = await prisma.room.upsert({
      where: { roomNumber: room.room_number.trim() },
      update: {
        zone,
        roomTypeId: mappedType.id,
        housekeepingStatus: mapRoomStatus(room.status),
        maintenanceNote: room.notes ?? null,
      },
      create: {
        roomNumber: room.room_number.trim(),
        zone,
        roomTypeId: mappedType.id,
        housekeepingStatus: mapRoomStatus(room.status),
        maintenanceNote: room.notes ?? null,
      },
      select: { id: true },
    });
    roomIdMap.set(room.id, saved.id);
  }
  console.log(`✅ [2/6] Đã đồng bộ ${roomIdMap.size} phòng.`);

  // 3. Khách hàng (guests) — dùng ID cố định `legacy-guest-<uuid>` để chạy lại không trùng
  const guestIdMap = new Map<string, string>();
  for (const g of legacyGuests) {
    const targetId = `legacy-guest-${g.id}`;
    await prisma.guest.upsert({
      where: { id: targetId },
      update: {
        fullName: g.full_name?.trim() || "Khách lưu trú",
        phone: g.phone?.trim() || null,
        email: g.email?.trim() || null,
        idNumber: g.id_number?.trim() || null,
        nationality: g.nationality?.trim() || "Việt Nam",
        notes: g.notes ?? null,
      },
      create: {
        id: targetId,
        fullName: g.full_name?.trim() || "Khách lưu trú",
        phone: g.phone?.trim() || null,
        email: g.email?.trim() || null,
        idNumber: g.id_number?.trim() || null,
        nationality: g.nationality?.trim() || "Việt Nam",
        notes: g.notes ?? null,
      },
    });
    guestIdMap.set(g.id, targetId);
  }
  console.log(`✅ [3/6] Đã đồng bộ ${guestIdMap.size} hồ sơ khách.`);

  // 4. Đơn đặt phòng (bookings)
  const bookingIdMap = new Map<string, string>();
  let skippedBookings = 0;
  for (const b of legacyBookings) {
    const newRoomId = roomIdMap.get(b.room_id);
    const newGuestId = guestIdMap.get(b.guest_id);
    if (!newRoomId || !newGuestId) {
      skippedBookings += 1;
      continue;
    }

    const inStr = toDateOnlyString(b.check_in_date);
    let outStr = toDateOnlyString(b.check_out_date);
    if (outStr <= inStr) {
      outStr = addOneDay(inStr);
    }

    const nights = Math.max(1, diffDays(inStr, outStr));
    const checkIn = fromZonedTime(`${inStr}T14:00:00`, APP_TIMEZONE);
    const checkOut = fromZonedTime(`${outStr}T12:00:00`, APP_TIMEZONE);
    const totalAmount = Math.max(0, Math.round(Number(b.total_amount ?? 0)));
    const paidAmount = Math.max(0, Math.round(Number(b.paid_amount ?? 0)));
    const roomPrice = Math.round(totalAmount / nights);
    const bookingCode =
      b.booking_code?.trim() || `LEGACY-${b.id.slice(0, 8).toUpperCase()}`;

    const saved = await prisma.booking.upsert({
      where: { bookingCode },
      update: {
        roomId: newRoomId,
        guestId: newGuestId,
        checkIn,
        checkOut,
        adults: Math.max(1, Number(b.num_guests ?? 2)),
        children: 0,
        roomPrice,
        totalAmount,
        paidAmount,
        status: mapBookingStatus(b.status),
        notes: b.notes ?? null,
      },
      create: {
        bookingCode,
        roomId: newRoomId,
        guestId: newGuestId,
        checkIn,
        checkOut,
        adults: Math.max(1, Number(b.num_guests ?? 2)),
        children: 0,
        roomPrice,
        totalAmount,
        paidAmount,
        source: BookingSource.DIRECT,
        status: mapBookingStatus(b.status),
        notes: b.notes ?? null,
      },
      select: { id: true },
    });
    bookingIdMap.set(b.id, saved.id);
  }
  console.log(
    `✅ [4/6] Đã đồng bộ ${bookingIdMap.size} đơn đặt phòng (bỏ qua ${skippedBookings} đơn thiếu phòng/khách).`
  );

  // 5. Thanh toán (payments)
  let migratedPayments = 0;
  for (const p of legacyPayments) {
    const newBookingId = bookingIdMap.get(p.booking_id);
    if (!newBookingId) continue;
    const targetId = `legacy-pay-${p.id}`;
    const amount = Math.max(0, Math.round(Number(p.amount ?? 0)));
    if (amount <= 0) continue;

    await prisma.payment.upsert({
      where: { id: targetId },
      update: {
        bookingId: newBookingId,
        amount,
        method: mapPaymentMethod(p.payment_method),
        paidAt: p.payment_date ? new Date(p.payment_date) : new Date(),
        note: p.notes ?? null,
      },
      create: {
        id: targetId,
        bookingId: newBookingId,
        amount,
        method: mapPaymentMethod(p.payment_method),
        paidAt: p.payment_date ? new Date(p.payment_date) : new Date(),
        note: p.notes ?? null,
      },
    });
    migratedPayments += 1;
  }
  console.log(`✅ [5/6] Đã đồng bộ ${migratedPayments} giao dịch thanh toán.`);

  // 6. Sổ quỹ Thu – Chi (revenue_entries & expense_entries -> cash_transactions)
  let migratedCash = 0;
  for (const rev of legacyRevenues) {
    const amount = Math.max(0, Math.round(Number(rev.amount ?? 0)));
    if (amount <= 0) continue;
    const dateStr = toDateOnlyString(rev.received_date);
    const occurredAt = fromZonedTime(`${dateStr}T12:00:00`, APP_TIMEZONE);
    const noteParts = [
      rev.customer_name ? `Khách: ${rev.customer_name}` : null,
      rev.duration ? `Thời lượng: ${rev.duration}` : null,
      rev.notes?.trim() || null,
    ].filter(Boolean);

    await prisma.cashTransaction.upsert({
      where: { id: `legacy-rev-${rev.id}` },
      update: {
        direction: CashDirection.INCOME,
        category: rev.item_name?.trim() || "Thu tiền phòng / dịch vụ",
        amount,
        method: mapPaymentMethod(rev.payment_method),
        note: noteParts.join(" • ") || null,
        occurredAt,
        createdBy: rev.receiver?.trim() || "Lễ tân",
      },
      create: {
        id: `legacy-rev-${rev.id}`,
        direction: CashDirection.INCOME,
        category: rev.item_name?.trim() || "Thu tiền phòng / dịch vụ",
        amount,
        method: mapPaymentMethod(rev.payment_method),
        note: noteParts.join(" • ") || null,
        occurredAt,
        createdBy: rev.receiver?.trim() || "Lễ tân",
      },
    });
    migratedCash += 1;
  }

  for (const exp of legacyExpenses) {
    const amount = Math.max(0, Math.round(Number(exp.amount ?? 0)));
    if (amount <= 0) continue;
    const dateStr = toDateOnlyString(exp.expense_date);
    const occurredAt = fromZonedTime(`${dateStr}T12:00:00`, APP_TIMEZONE);

    await prisma.cashTransaction.upsert({
      where: { id: `legacy-exp-${exp.id}` },
      update: {
        direction: CashDirection.EXPENSE,
        category: exp.expense_type?.trim() || "Chi phí vận hành",
        amount,
        method: PaymentMethod.CASH,
        note: exp.notes?.trim() || null,
        occurredAt,
        createdBy: exp.payer?.trim() || "Lễ tân",
      },
      create: {
        id: `legacy-exp-${exp.id}`,
        direction: CashDirection.EXPENSE,
        category: exp.expense_type?.trim() || "Chi phí vận hành",
        amount,
        method: PaymentMethod.CASH,
        note: exp.notes?.trim() || null,
        occurredAt,
        createdBy: exp.payer?.trim() || "Lễ tân",
      },
    });
    migratedCash += 1;
  }
  console.log(`✅ [6/6] Đã đồng bộ ${migratedCash} phiếu Thu – Chi sang cash_transactions.`);
  console.log("\n🎉 HOÀN TẤT CHUYỂN ĐỔI DỮ LIỆU SANG SCHEMA `desertvilla`!");
}

main()
  .catch((err) => {
    console.error("❌ Lỗi chuyển đổi dữ liệu:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
