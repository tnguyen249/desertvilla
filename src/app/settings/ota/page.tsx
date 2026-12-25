import type { Metadata } from "next";
import { OtaSettingsClient } from "@/components/ota/OtaSettingsClient";

export const metadata: Metadata = {
  title: "Cài đặt đồng bộ OTA — DesertVilla",
  description:
    "Quản lý liên kết iCal 2 chiều với Booking.com và xem cảnh báo đặt trùng.",
};

export default function OtaSettingsPage() {
  return <OtaSettingsClient />;
}
