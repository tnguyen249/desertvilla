"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Home,
  RefreshCw,
  Save,
  XCircle,
} from "lucide-react";
import type { SyncStatus } from "@prisma/client";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { OverbookingAlertBell } from "@/components/ota/OverbookingAlertBell";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

interface OtaRoomDTO {
  id: string;
  roomNumber: string;
  zone: string;
  icalImportUrl: string | null;
  icalExportToken: string;
  roomType: { name: string };
}

interface SyncLogDTO {
  id: string;
  source: string;
  status: SyncStatus;
  message: string;
  syncedAt: string;
  room: { roomNumber: string } | null;
}

const SYNC_STATUS_LABEL: Record<SyncStatus, string> = {
  SUCCESS: "Thành công",
  ERROR: "Lỗi",
  OVERBOOKING_ALERT: "Cảnh báo đặt trùng",
};

const SYNC_STATUS_BADGE: Record<SyncStatus, string> = {
  SUCCESS: "bg-emerald-100 text-emerald-800 border-emerald-200",
  ERROR: "bg-amber-100 text-amber-800 border-amber-200",
  OVERBOOKING_ALERT: "bg-rose-100 text-rose-800 border-rose-200",
};

export function OtaSettingsClient() {
  const [rooms, setRooms] = useState<OtaRoomDTO[]>([]);
  const [logs, setLogs] = useState<SyncLogDTO[]>([]);
  const [draftUrls, setDraftUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alertRefreshKey, setAlertRefreshKey] = useState(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ota/rooms", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tải dữ liệu cấu hình OTA.");
        return;
      }
      const roomList = (data.rooms ?? []) as OtaRoomDTO[];
      setRooms(roomList);
      setLogs((data.logs ?? []) as SyncLogDTO[]);

      const nextDraft: Record<string, string> = {};
      for (const room of roomList) {
        nextDraft[room.id] = room.icalImportUrl ?? "";
      }
      setDraftUrls(nextDraft);
    } catch {
      setError(
        "Không thể kết nối cơ sở dữ liệu. Vui lòng kiểm tra cấu hình Supabase trong .env."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveUrl = async (room: OtaRoomDTO) => {
    setSavingId(room.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/ota/rooms/${room.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ icalImportUrl: draftUrls[room.id] ?? "" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể lưu đường dẫn iCal.");
        return;
      }
      setRooms((prev) =>
        prev.map((item) => (item.id === room.id ? (data as OtaRoomDTO) : item))
      );
      setNotice(`Đã lưu liên kết iCal cho phòng ${room.roomNumber}.`);
    } catch {
      setError("Lỗi kết nối máy chủ khi lưu liên kết iCal.");
    } finally {
      setSavingId(null);
    }
  };

  const handleCopyExportLink = async (room: OtaRoomDTO) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/api/ical/export/${room.id}/${room.icalExportToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(room.id);
      setNotice(`Đã sao chép liên kết xuất iCal của phòng ${room.roomNumber}.`);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError("Trình duyệt không cho phép sao chép tự động.");
    }
  };

  const handleSyncSingle = async (room: OtaRoomDTO) => {
    setSyncingId(room.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/ota/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: room.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Đồng bộ phòng thất bại.");
        return;
      }
      const s = data.summary;
      setNotice(
        `Đã đồng bộ phòng ${room.roomNumber}: tạo mới ${s.created}, cập nhật ${s.updated}, hủy ${s.cancelled}, cảnh báo trùng ${s.alerts}.`
      );
      setAlertRefreshKey((prev) => prev + 1);
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ khi đồng bộ iCal.");
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/ota/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Đồng bộ toàn bộ thất bại.");
        return;
      }
      const s = data.summary;
      setNotice(
        `Đã đồng bộ ${s.syncedRooms} phòng: tạo mới ${s.created}, cập nhật ${s.updated}, hủy ${s.cancelled}, cảnh báo trùng ${s.alerts}, lỗi ${s.errors}.`
      );
      setAlertRefreshKey((prev) => prev + 1);
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ khi đồng bộ OTA.");
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <AppShell>
      <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-md border p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Về trang chủ"
            >
              <Home className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-lg font-bold tracking-tight">
                Cài đặt đồng bộ OTA (iCal 2 chiều)
              </h1>
              <p className="text-xs text-muted-foreground">
                Kết nối liên kết iCal nhập từ Booking.com và sao chép liên kết xuất cho từng phòng
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <OverbookingAlertBell refreshKey={alertRefreshKey} />
            <Link
              href="/calendar"
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
            >
              <CalendarDays className="h-4 w-4" />
              Lịch phòng
            </Link>
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={syncingAll || loading}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              <RefreshCw
                className={cn("h-4 w-4", syncingAll && "animate-spin")}
              />
              {syncingAll ? "Đang đồng bộ..." : "Đồng bộ ngay"}
            </button>
            <UserSessionBar compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {notice}
          </div>
        )}

        {/* Bảng cấu hình 20 phòng */}
        <section className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <div className="border-b px-4 py-3">
            <h2 className="text-base font-semibold">
              Danh sách liên kết iCal ({rooms.length} phòng)
            </h2>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Đang tải danh sách phòng...
            </div>
          ) : rooms.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Chưa có dữ liệu phòng. Vui lòng chạy seed dữ liệu mẫu trước.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Phòng</th>
                    <th className="px-4 py-3">Hạng / Khu vực</th>
                    <th className="px-4 py-3">
                      Liên kết nhập iCal (từ Booking.com)
                    </th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rooms.map((room) => (
                    <tr key={room.id} className="hover:bg-secondary/20">
                      <td className="whitespace-nowrap px-4 py-3 font-bold">
                        {room.roomNumber}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {room.roomType.name} • {room.zone}
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="url"
                          value={draftUrls[room.id] ?? ""}
                          onChange={(e) =>
                            setDraftUrls((prev) => ({
                              ...prev,
                              [room.id]: e.target.value,
                            }))
                          }
                          placeholder="https://admin.booking.com/hotel/hoteladmin/ical.html?..."
                          className="w-full rounded-md border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSaveUrl(room)}
                            disabled={savingId === room.id}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                          >
                            <Save className="h-3.5 w-3.5" />
                            {savingId === room.id ? "Đang lưu" : "Lưu"}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyExportLink(room)}
                            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                          >
                            {copiedId === room.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                Đã chép
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Chép link xuất
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSyncSingle(room)}
                            disabled={
                              syncingId === room.id || !room.icalImportUrl
                            }
                            title={
                              room.icalImportUrl
                                ? "Đồng bộ phòng này ngay"
                                : "Hãy lưu liên kết nhập iCal trước"
                            }
                            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-40"
                          >
                            <RefreshCw
                              className={cn(
                                "h-3.5 w-3.5",
                                syncingId === room.id && "animate-spin"
                              )}
                            />
                            Đồng bộ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Nhật ký đồng bộ */}
        <section className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <div className="border-b px-4 py-3">
            <h2 className="text-base font-semibold">
              Nhật ký đồng bộ gần đây ({logs.length})
            </h2>
          </div>

          {logs.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              Chưa có nhật ký đồng bộ nào.
            </div>
          ) : (
            <div className="divide-y">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                          SYNC_STATUS_BADGE[log.status]
                        )}
                      >
                        {log.status === "SUCCESS" && (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {log.status === "ERROR" && (
                          <XCircle className="h-3 w-3" />
                        )}
                        {log.status === "OVERBOOKING_ALERT" && (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {SYNC_STATUS_LABEL[log.status]}
                      </span>
                      {log.room && (
                        <span className="text-xs font-semibold text-foreground">
                          Phòng {log.room.roomNumber}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {log.source}
                      </span>
                    </div>
                    <p className="text-foreground">{log.message}</p>
                  </div>
                  <div className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(log.syncedAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
    </AppShell>
  );
}
