import type { Metadata } from "next";
import { CalendarClient } from "@/components/calendar/CalendarClient";

export const metadata: Metadata = {
  title: "Lịch phòng — DesertVilla",
  description:
    "Giao diện quản lý lịch đặt phòng theo dòng thời gian cho khách sạn DesertVilla.",
};

export default function CalendarPage() {
  return <CalendarClient />;
}
