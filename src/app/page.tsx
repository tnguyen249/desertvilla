import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BedDouble,
  CalendarDays,
  ClipboardCheck,
  Settings,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

const modules = [
  {
    href: "/front-desk",
    title: "Lễ tân trong ngày",
    description:
      "Danh sách khách đến hôm nay, khách đi hôm nay, khách đang lưu trú và ô tìm kiếm nhanh.",
    icon: ClipboardCheck,
  },
  {
    href: "/calendar",
    title: "Lịch phòng (Sơ đồ)",
    description:
      "Quản lý 20 phòng theo dòng thời gian, tạo đơn nhanh, nhận/trả phòng và thu tiền.",
    icon: CalendarDays,
  },
  {
    href: "/housekeeping",
    title: "Buồng phòng",
    description:
      "Ưu tiên phòng chưa dọn & khách sắp đến 14:00, ghi chú lý do bảo trì trên điện thoại.",
    icon: Sparkles,
  },
  {
    href: "/cashbook",
    title: "Thu – Chi & Chốt ca",
    description:
      "Sổ quỹ thu/chi vận hành, tính dòng tiền ròng và biên bản bàn giao ca lễ tân.",
    icon: Wallet,
  },
  {
    href: "/reports",
    title: "Báo cáo doanh thu",
    description:
      "Tách rõ doanh thu theo đêm trong kỳ và thực thu theo ngày thanh toán, dự báo 7 ngày tới.",
    icon: BarChart3,
  },
  {
    href: "/settings/rooms",
    title: "Quản lý Phòng & Giá",
    description:
      "Thêm/sửa phòng, hạng phòng và cấu hình bảng giá ngày thường / cuối tuần.",
    icon: BedDouble,
  },
  {
    href: "/settings/ota",
    title: "Cài đặt đồng bộ OTA",
    description:
      "Liên kết iCal 2 chiều đa kênh (Booking.com, Agoda, Airbnb), chống SSRF và cảnh báo đặt trùng.",
    icon: Settings,
  },
  {
    href: "/settings/users",
    title: "Nhân viên & Nhật ký",
    description:
      "Quản lý tài khoản, phân quyền vai trò và theo dõi nhật ký thao tác hệ thống.",
    icon: ShieldCheck,
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-background px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="text-sm font-medium uppercase tracking-wider text-primary">
              Hệ thống quản lý lưu trú
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              DesertVilla
            </h1>
            <p className="max-w-2xl text-base text-muted-foreground">
              Quản lý vận hành 20 phòng theo thời gian thực — tối ưu cho lễ tân
              trên máy tính và xem báo cáo / buồng phòng trên điện thoại.
            </p>
          </div>
          <UserSessionBar />
        </header>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-xl border bg-card p-5 text-card-foreground shadow-sm transition-all hover:border-primary/50 hover:shadow-md"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-secondary p-2.5 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold">{item.title}</h2>
                      <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </section>
      </div>
    </main>
  );
}
