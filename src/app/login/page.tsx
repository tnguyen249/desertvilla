import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Đăng nhập — DesertVilla",
  description: "Đăng nhập hệ thống quản lý khách sạn DesertVilla.",
};

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-6 rounded-xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8">
        <div className="space-y-1.5 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Hệ thống quản lý lưu trú
          </p>
          <h1 className="text-2xl font-bold tracking-tight">DesertVilla</h1>
          <p className="text-sm text-muted-foreground">
            Đăng nhập để truy cập Lịch phòng, Buồng phòng và Báo cáo.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="py-6 text-center text-sm text-muted-foreground">
              Đang tải biểu mẫu đăng nhập...
            </div>
          }
        >
          <LoginForm />
        </Suspense>

        <div className="text-center text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground hover:underline">
            ← Quay về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
