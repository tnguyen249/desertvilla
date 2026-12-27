"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { HousekeepingStatus } from "@prisma/client";
import type { RoomDTO } from "@/types/calendar";
import {
  HOUSEKEEPING_DOT_COLORS,
  HOUSEKEEPING_LABELS,
} from "@/lib/constants";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

type FilterStatus = "ALL" | HousekeepingStatus;

const STATUS_BADGE_CLASSES: Record<HousekeepingStatus, string> = {
  DIRTY: "bg-rose-100 text-rose-800 border-rose-200",
  INSPECTING: "bg-amber-100 text-amber-800 border-amber-200",
  CLEAN: "bg-emerald-100 text-emerald-800 border-emerald-200",
  MAINTENANCE: "bg-slate-200 text-slate-800 border-slate-300",
  OOO: "bg-rose-200 text-rose-900 border-rose-300",
};

const PRIORITY_ORDER: Record<HousekeepingStatus, number> = {
  DIRTY: 0,
  INSPECTING: 1,
  MAINTENANCE: 2,
  OOO: 2,
  CLEAN: 3,
};

export function HousekeepingClient() {
  const [rooms, setRooms] = useState<RoomDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("DIRTY");
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [maintenanceRoomId, setMaintenanceRoomId] = useState<string | null>(
    null
  );
  const [maintenanceNoteDraft, setMaintenanceNoteDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tải danh sách buồng phòng.");
        return;
      }
      setRooms(data as RoomDTO[]);
    } catch {
      setError(
        "Không thể kết nối cơ sở dữ liệu. Vui lòng kiểm tra file .env (Supabase)."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const updateStatus = async (
    room: RoomDTO,
    nextStatus: HousekeepingStatus,
    maintenanceNote?: string | null
  ) => {
    setUpdatingId(room.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/rooms/${room.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          housekeepingStatus: nextStatus,
          ...(maintenanceNote !== undefined ? { maintenanceNote } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật trạng thái phòng.");
        return;
      }
      setRooms((prev) =>
        prev.map((item) =>
          item.id === room.id
            ? { ...item, ...(data as RoomDTO) }
            : item
        )
      );
      setMaintenanceRoomId(null);
      setMaintenanceNoteDraft("");
      setNotice(
        `Phòng ${room.roomNumber} đã chuyển sang "${HOUSEKEEPING_LABELS[nextStatus]}".`
      );
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setUpdatingId(null);
    }
  };

  const zones = useMemo(
    () => Array.from(new Set(rooms.map((r) => r.zone))),
    [rooms]
  );

  const counts = useMemo(() => {
    const result: Record<HousekeepingStatus, number> = {
      DIRTY: 0,
      INSPECTING: 0,
      CLEAN: 0,
      MAINTENANCE: 0,
      OOO: 0,
    };
    for (const r of rooms) {
      result[r.housekeepingStatus] += 1;
    }
    return result;
  }, [rooms]);

  const visibleRooms = useMemo(() => {
    return rooms
      .filter((r) => {
        if (statusFilter !== "ALL" && r.housekeepingStatus !== statusFilter) {
          return false;
        }
        if (zoneFilter !== "ALL" && r.zone !== zoneFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Ưu tiên phòng sắp có khách đến 14:00 trong cùng trạng thái
        if (a.hasArrivalToday && !b.hasArrivalToday) return -1;
        if (!a.hasArrivalToday && b.hasArrivalToday) return 1;
        const diff =
          PRIORITY_ORDER[a.housekeepingStatus] -
          PRIORITY_ORDER[b.housekeepingStatus];
        if (diff !== 0) return diff;
        return a.roomNumber.localeCompare(b.roomNumber);
      });
  }, [rooms, statusFilter, zoneFilter]);

  return (
    <AppShell>
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
          <div>
            <h1 className="flex items-center gap-1.5 text-lg font-bold tracking-tight">
              <Sparkles className="h-5 w-5 text-primary" />
              Buồng phòng
            </h1>
            <p className="text-xs text-muted-foreground">
              Ưu tiên phòng chưa dọn & có khách sắp đến lúc 14:00
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadRooms}
              disabled={loading}
              className="rounded-md border p-2 hover:bg-muted disabled:opacity-60"
              aria-label="Làm mới danh sách"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
            <UserSessionBar compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-4">
        {/* Thẻ thống kê nhanh tối ưu chạm trên mobile */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {(["DIRTY", "INSPECTING", "CLEAN", "MAINTENANCE"] as const).map(
            (status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={cn(
                  "flex flex-col items-start rounded-xl border bg-card p-3 text-left transition-all",
                  statusFilter === status
                    ? "border-primary ring-2 ring-primary/20"
                    : "hover:bg-secondary/40"
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <span
                    className={cn(
                      "h-2.5 w-2.5 rounded-full",
                      HOUSEKEEPING_DOT_COLORS[status]
                    )}
                  />
                  {HOUSEKEEPING_LABELS[status]}
                </span>
                <span className="mt-1 text-2xl font-bold">{counts[status]}</span>
              </button>
            )
          )}
        </section>

        {/* Bộ lọc */}
        <section className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={cn(
              "rounded-full border px-3.5 py-2 text-xs font-medium",
              statusFilter === "ALL"
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card hover:bg-muted"
            )}
          >
            Tất cả ({rooms.length})
          </button>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-full border bg-card px-3.5 py-2 text-xs font-medium"
            aria-label="Lọc khu vực"
          >
            <option value="ALL">Tất cả khu vực</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </section>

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

        {/* Danh sách thẻ phòng lớn dễ bấm bằng 1 tay */}
        <section className="space-y-3">
          {loading ? (
            <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
              Đang tải danh sách phòng...
            </div>
          ) : visibleRooms.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
              {statusFilter === "DIRTY"
                ? "Tuyệt vời! Hiện không còn phòng nào chưa dọn."
                : "Không có phòng nào phù hợp bộ lọc."}
            </div>
          ) : (
            visibleRooms.map((room) => (
              <div
                key={room.id}
                className={cn(
                  "flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm",
                  room.hasArrivalToday &&
                    room.housekeepingStatus !== "CLEAN" &&
                    "border-amber-300 bg-amber-50/40"
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xl font-bold">{room.roomNumber}</span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                          STATUS_BADGE_CLASSES[room.housekeepingStatus]
                        )}
                      >
                        <span
                          className={cn(
                            "h-2 w-2 rounded-full",
                            HOUSEKEEPING_DOT_COLORS[room.housekeepingStatus]
                          )}
                        />
                        {HOUSEKEEPING_LABELS[room.housekeepingStatus]}
                      </span>
                      {room.hasArrivalToday && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          <Clock className="h-3 w-3" />
                          Khách sắp đến 14:00
                        </span>
                      )}
                      {room.isInHouse && (
                        <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-medium text-orange-800">
                          Đang có khách ở
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {room.roomType.name} • {room.zone}
                      {room.arrivalGuestName
                        ? ` • Khách đến: ${room.arrivalGuestName}`
                        : ""}
                    </p>
                    {room.maintenanceNote && (
                      <p className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                        <Wrench className="h-3.5 w-3.5" />
                        Lý do bảo trì: {room.maintenanceNote}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {room.housekeepingStatus !== "CLEAN" ? (
                      <button
                        type="button"
                        disabled={updatingId === room.id}
                        onClick={() => updateStatus(room, "CLEAN")}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 sm:flex-none"
                      >
                        <CheckCircle2 className="h-5 w-5" />
                        {updatingId === room.id
                          ? "Đang cập nhật..."
                          : "Đã dọn xong (Sẵn sàng)"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === room.id}
                        onClick={() => updateStatus(room, "DIRTY")}
                        className="inline-flex min-h-10 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        Đánh dấu chưa dọn
                      </button>
                    )}

                    {room.housekeepingStatus === "DIRTY" && (
                      <button
                        type="button"
                        disabled={updatingId === room.id}
                        onClick={() => updateStatus(room, "INSPECTING")}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border px-3.5 py-2 text-xs font-medium hover:bg-muted disabled:opacity-60"
                      >
                        Đang kiểm tra
                      </button>
                    )}

                    {room.housekeepingStatus !== "MAINTENANCE" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMaintenanceRoomId(
                            maintenanceRoomId === room.id ? null : room.id
                          );
                          setMaintenanceNoteDraft(room.maintenanceNote ?? "");
                        }}
                        className="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        Báo bảo trì
                      </button>
                    )}
                  </div>
                </div>

                {maintenanceRoomId === room.id && (
                  <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row">
                    <input
                      type="text"
                      value={maintenanceNoteDraft}
                      onChange={(e) => setMaintenanceNoteDraft(e.target.value)}
                      placeholder="Nhập lý do bảo trì (VD: hỏng điều hòa, rò nước...)"
                      className="flex-1 rounded-md border bg-white px-3 py-2 text-sm"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={updatingId === room.id}
                        onClick={() => {
                          if (!maintenanceNoteDraft.trim()) {
                            setError(
                              "Bắt buộc nhập lý do cụ thể trước khi chuyển sang Bảo trì."
                            );
                            return;
                          }
                          updateStatus(
                            room,
                            "MAINTENANCE",
                            maintenanceNoteDraft.trim()
                          );
                        }}
                        className="rounded-md bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Lưu bảo trì
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === room.id}
                        onClick={() => {
                          if (!maintenanceNoteDraft.trim()) {
                            setError(
                              "Bắt buộc nhập lý do cụ thể trước khi khóa phòng Ngừng bán (OOO)."
                            );
                            return;
                          }
                          updateStatus(
                            room,
                            "OOO",
                            maintenanceNoteDraft.trim()
                          );
                        }}
                        className="rounded-md bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800"
                      >
                        Khóa phòng (OOO)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMaintenanceRoomId(null)}
                        className="rounded-md border bg-white px-3 py-2 text-xs hover:bg-muted"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      </main>
    </AppShell>
  );
}
