import type {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  PaymentMethod,
} from "@prisma/client";

export interface RoomTypeDTO {
  id: string;
  name: string;
  basePrice: number;
  weekendPrice: number | null;
  maxGuests: number;
  description: string | null;
}

export interface RoomDTO {
  id: string;
  roomNumber: string;
  zone: string;
  roomTypeId: string;
  roomType: RoomTypeDTO;
  housekeepingStatus: HousekeepingStatus;
  maintenanceNote?: string | null;
  hasArrivalToday?: boolean;
  arrivalGuestName?: string | null;
  isInHouse?: boolean;
  inHouseGuestName?: string | null;
}

export interface GuestDTO {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  idNumber: string | null;
  idImageUrl?: string | null;
  nationality: string;
  notes: string | null;
}

export interface ExtraChargeDTO {
  id: string;
  bookingId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  status?: "PENDING" | "SERVED" | "VOIDED";
  servedAt?: string | null;
  voidReason?: string | null;
  createdAt: string;
}

export interface PaymentDTO {
  id: string;
  bookingId: string;
  amount: number;
  type?: "PAYMENT" | "DEPOSIT" | "REFUND" | "DEBT";
  method: PaymentMethod;
  paidAt: string;
  note: string | null;
}

export interface BookingDTO {
  id: string;
  bookingCode: string;
  roomId: string;
  room: RoomDTO;
  guestId: string;
  guest: GuestDTO;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  roomPrice: number;
  totalAmount: number;
  paidAmount: number;
  source: BookingSource;
  status: BookingStatus;
  isBackdated?: boolean;
  externalId: string | null;
  notes: string | null;
  extraCharges: ExtraChargeDTO[];
  payments: PaymentDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface CalendarResponseDTO {
  startDate: string;
  days: number;
  todayStr: string;
  zones: string[];
  roomTypes: RoomTypeDTO[];
  rooms: RoomDTO[];
  bookings: BookingDTO[];
  totalRoomsCount: number;
  availableTodayCount: number;
}
