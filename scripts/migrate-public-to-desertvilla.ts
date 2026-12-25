/**
 * Script chuyển đổi dữ liệu 1 lần an toàn từ schema cũ `public` -> schema mới `desertvilla`.
 * Mặc định chạy chế độ DRY-RUN (chỉ đếm & kiểm tra, không ghi dữ liệu).
 *
 * Cách dùng:
 *   npx tsx scripts/migrate-public-to-desertvilla.ts          # Kiểm tra (dry-run)
 *   npx tsx scripts/migrate-public-to-desertvilla.ts --apply  # Thực thi chuyển dữ liệu
 */

import { PrismaClient } from "@prisma/client";

const APPLY = process.argv.includes("--apply");
const prisma = new PrismaClient();

async function main() {
  console.log(
    APPLY
      ? "🚀 CHẾ ĐỘ THỰC THI (--apply): Sẽ ghi dữ liệu vào schema desertvilla."
      : "🔍 CHẾ ĐỘ DRY-RUN: Chỉ kiểm tra & thống kê dữ liệu nguồn (không ghi DB)."
  );

  // Kiểm tra số lượng bản ghi ở schema `public`
  const counts = await prisma.$queryRawUnsafe<
    Array<{ table_name: string; row_count: bigint }>
  >(`
    SELECT 'room_types' AS table_name, COUNT(*)::bigint AS row_count FROM public.room_types
    UNION ALL SELECT 'rooms', COUNT(*)::bigint FROM public.rooms
    UNION ALL SELECT 'guests', COUNT(*)::bigint FROM public.guests
    UNION ALL SELECT 'bookings', COUNT(*)::bigint FROM public.bookings
    UNION ALL SELECT 'revenue_entries', COUNT(*)::bigint FROM public.revenue_entries
    UNION ALL SELECT 'expense_entries', COUNT(*)::bigint FROM public.expense_entries
  `);

  console.log("\n📊 Thống kê dữ liệu nguồn (schema public):");
  for (const row of counts) {
    console.log(`  - ${row.table_name}: ${row.row_count.toString()} dòng`);
  }

  if (!APPLY) {
    console.log(
      "\n✅ Dry-run hoàn tất. Khi đã sẵn sàng và sao lưu DB, chạy lại với cờ --apply."
    );
    return;
  }

  console.log("\n⏳ Bắt đầu chuyển đổi hạng phòng & phòng (idempotent upsert)...");
  const legacyRoomTypes = await prisma.$queryRawUnsafe<
    Array<{
      name: string;
      base_price: number | null;
      max_guests: number | null;
      description: string | null;
    }>
  >(
    `SELECT name, base_price, max_guests, description FROM public.room_types`
  );

  let migratedTypes = 0;
  for (const rt of legacyRoomTypes) {
    if (!rt.name) continue;
    await prisma.roomType.upsert({
      where: { name: rt.name },
      update: {
        basePrice: Math.round(Number(rt.base_price ?? 650000)),
        maxGuests: Number(rt.max_guests ?? 2),
        description: rt.description ?? null,
      },
      create: {
        name: rt.name,
        basePrice: Math.round(Number(rt.base_price ?? 650000)),
        maxGuests: Number(rt.max_guests ?? 2),
        description: rt.description ?? null,
      },
    });
    migratedTypes += 1;
  }

  console.log(`✅ Đã đồng bộ ${migratedTypes} hạng phòng sang desertvilla.room_types.`);
  console.log(
    "ℹ️ Với bảng rooms, guests, bookings, revenue_entries, expense_entries: vui lòng kiểm tra ánh xạ tên cột thực tế trên Supabase trước khi mở rộng vòng lặp upsert."
  );
}

main()
  .catch((err) => {
    console.error("❌ Lỗi chuyển đổi dữ liệu:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
