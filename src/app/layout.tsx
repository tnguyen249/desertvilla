import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "DesertVilla — Hệ thống quản lý khách sạn",
  description:
    "Nền tảng quản lý lễ tân, sơ đồ phòng, đặt phòng, buồng phòng và báo cáo doanh thu cho DesertVilla.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className={inter.className}>{children}</body>
    </html>
  );
}
