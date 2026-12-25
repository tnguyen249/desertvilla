import type { Metadata } from "next";
import { HousekeepingClient } from "@/components/housekeeping/HousekeepingClient";

export const metadata: Metadata = {
  title: "Buồng phòng — DesertVilla",
  description:
    "Giao diện tối ưu cho điện thoại giúp nhân viên buồng phòng cập nhật trạng thái dọn phòng nhanh chóng.",
};

export default function HousekeepingPage() {
  return <HousekeepingClient />;
}
