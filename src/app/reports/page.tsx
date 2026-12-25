import type { Metadata } from "next";
import { ReportsClient } from "@/components/reports/ReportsClient";

export const metadata: Metadata = {
  title: "Báo cáo doanh thu & công suất — DesertVilla",
  description:
    "Biểu đồ công suất phòng, doanh thu theo nguồn và dự báo phòng trống 7 ngày tới.",
};

export default function ReportsPage() {
  return <ReportsClient />;
}
