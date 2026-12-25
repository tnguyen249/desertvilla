"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BedDouble,
  CalendarDays,
  ClipboardCheck,
  Home,
  Settings,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Tổng quan", icon: Home, mobilePrimary: false },
  {
    href: "/front-desk",
    label: "Lễ tân",
    icon: ClipboardCheck,
    mobilePrimary: true,
  },
  {
    href: "/calendar",
    label: "Lịch phòng",
    icon: CalendarDays,
    mobilePrimary: true,
  },
  {
    href: "/housekeeping",
    label: "Buồng phòng",
    icon: Sparkles,
    mobilePrimary: true,
  },
  { href: "/cashbook", label: "Thu – Chi", icon: Wallet, mobilePrimary: true },
  { href: "/reports", label: "Báo cáo", icon: BarChart3, mobilePrimary: true },
  {
    href: "/settings/rooms",
    label: "Phòng & Giá",
    icon: BedDouble,
    mobilePrimary: false,
  },
  {
    href: "/settings/ota",
    label: "Đồng bộ OTA",
    icon: Settings,
    mobilePrimary: false,
  },
  {
    href: "/settings/users",
    label: "Nhân viên & Log",
    icon: ShieldCheck,
    mobilePrimary: false,
  },
];

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="min-h-screen bg-background lg:flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-56 lg:shrink-0 lg:flex-col lg:border-r lg:bg-card print:hidden">
        <div className="border-b px-4 py-4">
          <Link href="/" className="block">
            <div className="text-lg font-bold tracking-tight text-primary">
              DesertVilla
            </div>
            <div className="text-[11px] text-muted-foreground">
              Quản lý lưu trú & lễ tân
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Điều hướng chính">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Nội dung chính */}
      <div className="min-w-0 flex-1 pb-20 lg:pb-0">{children}</div>

      {/* Bottom Nav Mobile */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t bg-card/95 backdrop-blur lg:hidden print:hidden"
        aria-label="Điều hướng nhanh trên điện thoại"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.filter((item) => item.mobilePrimary).map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-1.5 text-[10px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className={cn("h-5 w-5", active && "text-primary")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
