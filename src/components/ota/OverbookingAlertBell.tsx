"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, Check } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface AlertItem {
  id: string;
  source: string;
  message: string;
  syncedAt: string;
  resolvedAt: string | null;
  room: { roomNumber: string } | null;
}

interface OverbookingAlertBellProps {
  refreshKey?: number;
}

export function OverbookingAlertBell({
  refreshKey = 0,
}: OverbookingAlertBellProps) {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/ota/alerts", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setAlerts((data.alerts ?? []) as AlertItem[]);
    } catch {
      // Im lặng khi chưa kết nối database để không làm gián đoạn header
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts, refreshKey]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const handleResolve = async (alertId: string) => {
    setResolvingId(alertId);
    try {
      const res = await fetch(`/api/ota/alerts/${alertId}`, {
        method: "PATCH",
      });
      if (res.ok) {
        setAlerts((prev) => prev.filter((item) => item.id !== alertId));
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời
    } finally {
      setResolvingId(null);
    }
  };

  const count = alerts.length;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "relative inline-flex items-center justify-center rounded-md border p-2 transition-colors",
          count > 0
            ? "border-rose-300 bg-rose-50 text-rose-600 hover:bg-rose-100"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
        aria-label="Cảnh báo đặt trùng phòng"
        title="Cảnh báo đặt trùng phòng từ OTA"
      >
        <Bell className="h-4 w-4" />
        {count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-lg border bg-card text-card-foreground shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b bg-secondary/50 px-3 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Cảnh báo đặt trùng ({count})
            </span>
            <Link
              href="/settings/ota"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-primary hover:underline"
            >
              Xem nhật ký
            </Link>
          </div>

          <div className="max-h-80 divide-y overflow-y-auto">
            {alerts.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                Không có cảnh báo đặt trùng chưa xử lý.
              </p>
            ) : (
              alerts.map((item) => (
                <div key={item.id} className="space-y-1.5 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-rose-700">
                      {item.room ? `Phòng ${item.room.roomNumber}` : "Cảnh báo OTA"}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {formatDateTime(item.syncedAt)}
                    </span>
                  </div>
                  <p className="leading-relaxed text-foreground">
                    {item.message}
                  </p>
                  <div className="flex justify-end pt-0.5">
                    <button
                      type="button"
                      disabled={resolvingId === item.id}
                      onClick={() => handleResolve(item.id)}
                      className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                    >
                      <Check className="h-3 w-3" />
                      {resolvingId === item.id ? "Đang lưu..." : "Đã xử lý"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
