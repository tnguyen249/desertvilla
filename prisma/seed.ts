import {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  PaymentMethod,
  PrismaClient,
  SyncStatus,
  UserRole,
} from "@prisma/client";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";

const prisma = new PrismaClient();
const TIMEZONE = "Asia/Ho_Chi_Minh";

/**
 * Tạo DateTime UTC tương ứng với một ngày lệch `offsetDays` so với hôm nay
 * tại múi giờ Asia/Ho_Chi_Minh, kèm giờ/phút cụ thể (mặc định giờ nhận 14:00 / trả 12:00).
 */
function buildVnDate(offsetDays: number, hour: number, minute = 0): Date {
  const todayStr = formatInTimeZone(new Date(), TIMEZONE, "yyyy-MM-dd");
  const [year, month, day] = todayStr.split("-").map(Number);
  const utcBase = new Date(Date.UTC(year, month - 1, day + offsetDays));
  const targetDateStr = utcBase.toISOString().slice(0, 10);
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return fromZonedTime(`${targetDateStr}T${hh}:${mm}:00`, TIMEZONE);
}

/**
 * Tính thứ Hai đầu tuần hiện tại (offset so với hôm nay).
 */
function getMondayOffsetFromToday(): number {
  const isoWeekday = Number(formatInTimeZone(new Date(), TIMEZONE, "i")); // 1 = Thứ 2 ... 7 = Chủ nhật
  return 1 - isoWeekday;
}

async function main() {
  console.log("Bắt đầu khởi tạo dữ liệu mẫu cho DesertVilla...");

  // 1. Tài khoản người dùng mẫu
  const users = [
    { email: "admin@desertvilla.vn", name: "Quản trị viên DesertVilla", role: UserRole.ADMIN },
    { email: "quanly@desertvilla.vn", name: "Nguyễn Minh Tuấn", role: UserRole.MANAGER },
    { email: "letan@desertvilla.vn", name: "Trần Thị Lan Anh", role: UserRole.RECEPTIONIST },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: { name: user.name, role: user.role },
      create: user,
    });
  }

  // 2. 3 hạng phòng
  const roomTypeDefs = [
    {
      name: "Standard",
      basePrice: 650000,
      maxGuests: 2,
      description: "Phòng tiêu chuẩn ấm cúng, đầy đủ tiện nghi cơ bản cho 2 khách.",
    },
    {
      name: "Deluxe",
      basePrice: 950000,
      maxGuests: 2,
      description: "Phòng rộng rãi có ban công thoáng mát, tầm nhìn vườn hoặc hồ bơi.",
    },
    {
      name: "Family",
      basePrice: 1450000,
      maxGuests: 4,
      description: "Phòng gia đình 2 giường lớn, phù hợp cho nhóm bạn hoặc gia đình 4 người.",
    },
  ];

  const roomTypeMap = new Map<string, { id: string; basePrice: number }>();
  for (const rt of roomTypeDefs) {
    const saved = await prisma.roomType.upsert({
      where: { name: rt.name },
      update: {
        basePrice: rt.basePrice,
        maxGuests: rt.maxGuests,
        description: rt.description,
      },
      create: rt,
    });
    roomTypeMap.set(saved.name, { id: saved.id, basePrice: saved.basePrice });
  }

  // 3. 20 phòng chia làm 2 khu vực: Dãy Vườn (10 phòng) & Dãy Hồ Bơi (10 phòng)
  const roomDefs: Array<{
    roomNumber: string;
    zone: string;
    typeName: string;
    housekeepingStatus: HousekeepingStatus;
  }> = [
    // Dãy Vườn: V101–V105 (Standard), V106–V108 (Deluxe), V109–V110 (Family)
    { roomNumber: "V101", zone: "Dãy Vườn", typeName: "Standard", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "V102", zone: "Dãy Vườn", typeName: "Standard", housekeepingStatus: HousekeepingStatus.DIRTY },
    { roomNumber: "V103", zone: "Dãy Vườn", typeName: "Standard", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "V104", zone: "Dãy Vườn", typeName: "Standard", housekeepingStatus: HousekeepingStatus.INSPECTING },
    { roomNumber: "V105", zone: "Dãy Vườn", typeName: "Standard", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "V106", zone: "Dãy Vườn", typeName: "Deluxe", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "V107", zone: "Dãy Vườn", typeName: "Deluxe", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "V108", zone: "Dãy Vườn", typeName: "Deluxe", housekeepingStatus: HousekeepingStatus.MAINTENANCE },
    { roomNumber: "V109", zone: "Dãy Vườn", typeName: "Family", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "V110", zone: "Dãy Vườn", typeName: "Family", housekeepingStatus: HousekeepingStatus.CLEAN },

    // Dãy Hồ Bơi: H201–H203 (Standard), H204–H207 (Deluxe), H208–H210 (Family)
    { roomNumber: "H201", zone: "Dãy Hồ Bơi", typeName: "Standard", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "H202", zone: "Dãy Hồ Bơi", typeName: "Standard", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "H203", zone: "Dãy Hồ Bơi", typeName: "Standard", housekeepingStatus: HousekeepingStatus.DIRTY },
    { roomNumber: "H204", zone: "Dãy Hồ Bơi", typeName: "Deluxe", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "H205", zone: "Dãy Hồ Bơi", typeName: "Deluxe", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "H206", zone: "Dãy Hồ Bơi", typeName: "Deluxe", housekeepingStatus: HousekeepingStatus.INSPECTING },
    { roomNumber: "H207", zone: "Dãy Hồ Bơi", typeName: "Deluxe", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "H208", zone: "Dãy Hồ Bơi", typeName: "Family", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "H209", zone: "Dãy Hồ Bơi", typeName: "Family", housekeepingStatus: HousekeepingStatus.CLEAN },
    { roomNumber: "H210", zone: "Dãy Hồ Bơi", typeName: "Family", housekeepingStatus: HousekeepingStatus.CLEAN },
  ];

  const roomMap = new Map<string, { id: string; roomTypeId: string }>();
  for (const room of roomDefs) {
    const typeInfo = roomTypeMap.get(room.typeName);
    if (!typeInfo) throw new Error(`Không tìm thấy hạng phòng: ${room.typeName}`);

    const saved = await prisma.room.upsert({
      where: { roomNumber: room.roomNumber },
      update: {
        zone: room.zone,
        roomTypeId: typeInfo.id,
        housekeepingStatus: room.housekeepingStatus,
      },
      create: {
        roomNumber: room.roomNumber,
        zone: room.zone,
        roomTypeId: typeInfo.id,
        housekeepingStatus: room.housekeepingStatus,
        icalExportToken: `desertvilla-ical-${room.roomNumber.toLowerCase()}`,
      },
    });
    roomMap.set(saved.roomNumber, { id: saved.id, roomTypeId: saved.roomTypeId });
  }

  // 4. 5 đơn đặt phòng mẫu trong tuần hiện tại
  const mondayOffset = getMondayOffsetFromToday();

  const sampleBookings = [
    {
      bookingCode: "DV-TEST-001",
      roomNumber: "V101",
      guest: {
        id: "guest-seed-001",
        fullName: "Lê Hoàng Nam",
        phone: "0905123456",
        email: "nam.le@example.com",
        idNumber: "079092001234",
        nationality: "Việt Nam",
        notes: "Khách quen, thích phòng yên tĩnh.",
      },
      checkIn: buildVnDate(mondayOffset + 3, 14, 0),
      checkOut: buildVnDate(mondayOffset + 5, 12, 0),
      nights: 2,
      adults: 2,
      children: 0,
      roomPrice: 650000,
      source: BookingSource.DIRECT,
      status: BookingStatus.CHECKED_IN,
      externalId: null,
      notes: "Nhận phòng sớm 13:00.",
      extraCharges: [
        { itemName: "Nước suối", quantity: 4, unitPrice: 15000 },
      ],
      payments: [
        { amount: 650000, method: PaymentMethod.BANK_TRANSFER, note: "Tiền cọc giữ phòng" },
      ],
    },
    {
      bookingCode: "DV-TEST-002",
      roomNumber: "H204",
      guest: {
        id: "guest-seed-002",
        fullName: "Phạm Thu Hà",
        phone: "0912345678",
        email: "thuha.pham@example.com",
        idNumber: "001195005678",
        nationality: "Việt Nam",
        notes: null,
      },
      checkIn: buildVnDate(mondayOffset + 2, 14, 0),
      checkOut: buildVnDate(mondayOffset + 5, 12, 0),
      nights: 3,
      adults: 2,
      children: 0,
      roomPrice: 950000,
      source: BookingSource.BOOKING_COM,
      status: BookingStatus.CHECKED_IN,
      externalId: "BDC-2026-88412",
      notes: "Khách đặt kèm ăn sáng.",
      extraCharges: [
        { itemName: "Thuê xe máy", quantity: 2, unitPrice: 150000 },
        { itemName: "Giặt ủi", quantity: 1, unitPrice: 80000 },
      ],
      payments: [
        { amount: 2850000, method: PaymentMethod.OTA_COLLECT, note: "Booking.com thu hộ tiền phòng" },
      ],
    },
    {
      bookingCode: "DV-TEST-003",
      roomNumber: "H208",
      guest: {
        id: "guest-seed-003",
        fullName: "Nguyễn Đức Anh",
        phone: "0988776655",
        email: "ducanh.nguyen@example.com",
        idNumber: "048088009876",
        nationality: "Việt Nam",
        notes: "Gia đình có trẻ nhỏ, cần thêm 1 gối.",
      },
      checkIn: buildVnDate(mondayOffset + 5, 14, 0),
      checkOut: buildVnDate(mondayOffset + 6, 12, 0),
      nights: 1,
      adults: 2,
      children: 2,
      roomPrice: 1450000,
      source: BookingSource.AGODA,
      status: BookingStatus.CONFIRMED,
      externalId: "AGD-2026-55109",
      notes: "Dự kiến đến lúc 16:00.",
      extraCharges: [],
      payments: [
        { amount: 1450000, method: PaymentMethod.OTA_COLLECT, note: "Đã thanh toán qua Agoda" },
      ],
    },
    {
      bookingCode: "DV-TEST-004",
      roomNumber: "V106",
      guest: {
        id: "guest-seed-004",
        fullName: "Trần Mỹ Linh",
        phone: "0933445566",
        email: null,
        idNumber: "079197003344",
        nationality: "Việt Nam",
        notes: null,
      },
      checkIn: buildVnDate(mondayOffset + 4, 14, 0),
      checkOut: buildVnDate(mondayOffset + 6, 12, 0),
      nights: 2,
      adults: 2,
      children: 0,
      roomPrice: 950000,
      source: BookingSource.FACEBOOK,
      status: BookingStatus.CONFIRMED,
      externalId: null,
      notes: "Khách đặt qua fanpage DesertVilla.",
      extraCharges: [],
      payments: [
        { amount: 500000, method: PaymentMethod.CASH, note: "Đặt cọc tiền mặt tại quầy" },
      ],
    },
    {
      bookingCode: "DV-TEST-005",
      roomNumber: "V102",
      guest: {
        id: "guest-seed-005",
        fullName: "David Miller",
        phone: "+61412345678",
        email: "david.miller@example.com",
        idNumber: "PA99887766",
        nationality: "Úc",
        notes: "Khách lẻ vãng lai, đã xuất hóa đơn.",
      },
      checkIn: buildVnDate(mondayOffset + 0, 14, 0),
      checkOut: buildVnDate(mondayOffset + 2, 12, 0),
      nights: 2,
      adults: 1,
      children: 0,
      roomPrice: 650000,
      source: BookingSource.WALK_IN,
      status: BookingStatus.CHECKED_OUT,
      externalId: null,
      notes: "Trả phòng đúng giờ.",
      extraCharges: [
        { itemName: "Nước suối", quantity: 2, unitPrice: 15000 },
      ],
      payments: [
        { amount: 1330000, method: PaymentMethod.CARD, note: "Thanh toán đủ khi trả phòng" },
      ],
    },
  ];

  for (const item of sampleBookings) {
    const room = roomMap.get(item.roomNumber);
    if (!room) throw new Error(`Không tìm thấy phòng: ${item.roomNumber}`);

    const guest = await prisma.guest.upsert({
      where: { id: item.guest.id },
      update: {
        fullName: item.guest.fullName,
        phone: item.guest.phone,
        email: item.guest.email,
        idNumber: item.guest.idNumber,
        nationality: item.guest.nationality,
        notes: item.guest.notes,
      },
      create: item.guest,
    });

    const extraTotal = item.extraCharges.reduce(
      (sum, charge) => sum + charge.quantity * charge.unitPrice,
      0
    );
    const totalAmount = item.nights * item.roomPrice + extraTotal;
    const paidAmount = item.payments.reduce((sum, p) => sum + p.amount, 0);

    const existing = await prisma.booking.findUnique({
      where: { bookingCode: item.bookingCode },
      select: { id: true },
    });

    if (existing) {
      await prisma.booking.update({
        where: { id: existing.id },
        data: {
          roomId: room.id,
          guestId: guest.id,
          checkIn: item.checkIn,
          checkOut: item.checkOut,
          adults: item.adults,
          children: item.children,
          roomPrice: item.roomPrice,
          totalAmount,
          paidAmount,
          source: item.source,
          status: item.status,
          externalId: item.externalId,
          notes: item.notes,
        },
      });
    } else {
      await prisma.booking.create({
        data: {
          bookingCode: item.bookingCode,
          roomId: room.id,
          guestId: guest.id,
          checkIn: item.checkIn,
          checkOut: item.checkOut,
          adults: item.adults,
          children: item.children,
          roomPrice: item.roomPrice,
          totalAmount,
          paidAmount,
          source: item.source,
          status: item.status,
          externalId: item.externalId,
          notes: item.notes,
          extraCharges: {
            create: item.extraCharges.map((charge) => ({
              itemName: charge.itemName,
              quantity: charge.quantity,
              unitPrice: charge.unitPrice,
              totalPrice: charge.quantity * charge.unitPrice,
            })),
          },
          payments: {
            create: item.payments.map((payment) => ({
              amount: payment.amount,
              method: payment.method,
              note: payment.note,
            })),
          },
        },
      });
    }
  }

  // 5. Log đồng bộ mẫu (chỉ tạo nếu chưa có)
  const syncCount = await prisma.syncLog.count();
  if (syncCount === 0) {
    const h204 = roomMap.get("H204");
    await prisma.syncLog.create({
      data: {
        roomId: h204?.id ?? null,
        source: "BOOKING_COM",
        status: SyncStatus.SUCCESS,
        message: "Đồng bộ thành công dữ liệu đặt phòng mẫu từ Booking.com.",
      },
    });
  }

  console.log("Hoàn tất khởi tạo dữ liệu mẫu: 3 hạng phòng, 20 phòng, 5 đơn đặt phòng.");
}

main()
  .catch((error) => {
    console.error("Lỗi khi chạy seed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
