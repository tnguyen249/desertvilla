"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, LogOut, UserCircle2 } from "lucide-react";
import type { UserRole } from "@prisma/client";
import { USER_ROLE_LABELS } from "@/lib/constants";
import { createClient } from "@/lib/supabase/client";

interface SessionUser {
  email: string;
  name: string;
  role: UserRole;
}

interface UserSessionBarProps {
  compact?: boolean;
}

export function UserSessionBar({ compact = false }: UserSessionBarProps) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.authenticated && data.user) {
          setUser(data.user as SessionUser);
        } else {
          setUser(null);
        }
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      try {
        const supabase = createClient();
        await supabase.auth.signOut();
      } catch {
        // Bỏ qua nếu môi trường chưa cấu hình client Supabase
      }
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  if (!loaded) {
    return (
      <div
        className="h-9 w-24 animate-pulse rounded-md border bg-muted/50"
        aria-hidden="true"
      />
    );
  }

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted"
      >
        <LogIn className="h-4 w-4" aria-hidden="true" />
        <span>Đăng nhập</span>
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <div
        className="flex items-center gap-2 rounded-md border bg-secondary/50 px-2.5 py-1.5 text-xs"
        title={`${user.name} (${user.email}) — ${USER_ROLE_LABELS[user.role]}`}
      >
        <UserCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {!compact ? (
          <div className="leading-tight">
            <p className="max-w-[160px] truncate font-semibold text-foreground">
              {user.name}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {USER_ROLE_LABELS[user.role]}
            </p>
          </div>
        ) : (
          <span className="hidden max-w-[130px] truncate font-medium text-foreground md:inline">
            {user.name}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={handleLogout}
        disabled={signingOut}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60 sm:text-sm"
        title="Đăng xuất khỏi hệ thống"
        aria-label="Đăng xuất"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        <span className={compact ? "hidden lg:inline" : "inline"}>
          {signingOut ? "Đang thoát..." : "Đăng xuất"}
        </span>
      </button>
    </div>
  );
}
