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
  Link2,
  Plus,
  Power,
  RefreshCw,
  Save,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { IcalChannel, SyncStatus } from "@prisma/client";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { OverbookingAlertBell } from "@/components/ota/OverbookingAlertBell";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

interface OtaFeedDTO {
  id: string;
  roomId: string;
  channel: IcalChannel;
  label: string | null;
  url: string;
  isActive: boolean;
  lastSyncedAt: string | null;
  lastStatus: SyncStatus | null;
}

interface OtaRoomDTO {
  id: string;
  roomNumber: string;
  zone: string;
  icalImportUrl: string | null;
  icalExportToken: string;
  roomType: { name: string };
  icalFeeds: OtaFeedDTO[];
}

interface SyncLogDTO {
  id: string;
  source: string;
  status: SyncStatus;
  message: string;
  syncedAt: string;
  room: { roomNumber: string } | null;
}

const CHANNEL_LABELS: Record<IcalChannel, string> = {
  BOOKING_COM: "Booking.com",
  AGODA: "Agoda",
  AIRBNB: "Airbnb",
  OTHER: "Kênh khác",
};

const CHANNEL_BADGE_CLASSES: Record<IcalChannel, string> = {
  BOOKING_COM: "bg-blue-100 text-blue-800 border-blue-200",
  AGODA: "bg-sky-100 text-sky-800 border-sky-200",
  AIRBNB: "bg-rose-100 text-rose-800 border-rose-200",
  OTHER: "bg-slate-100 text-slate-700 border-slate-200",
};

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

  // State thêm kênh iCal mới theo từng phòng
  const [addingRoomId, setAddingRoomId] = useState<string | null>(null);
  const [newFeedChannel, setNewFeedChannel] =
    useState<IcalChannel>("BOOKING_COM");
  const [newFeedLabel, setNewFeedLabel] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [submittingFeed, setSubmittingFeed] = useState(false);
  const [busyFeedId, setBusyFeedId] = useState<string | null>(null);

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
      const roomList = ((data.rooms ?? []) as OtaRoomDTO[]).map((r) => ({
        ...r,
        icalFeeds: r.icalFeeds ?? [],
      }));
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

  const handleSaveLegacyUrl = async (room: OtaRoomDTO) => {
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
        prev.map((item) =>
          item.id === room.id
            ? { ...item, icalImportUrl: data.icalImportUrl ?? null }
            : item
        )
      );
      setNotice(`Đã lưu liên kết iCal mặc định cho phòng ${room.roomNumber}.`);
    } catch {
      setError("Lỗi kết nối máy chủ khi lưu liên kết iCal.");
    } finally {
      setSavingId(null);
    }
  };

  const openAddFeedForm = (roomId: string) => {
    setAddingRoomId(roomId);
    setNewFeedChannel("BOOKING_COM");
    setNewFeedLabel("");
    setNewFeedUrl("");
    setError(null);
  };

  const handleAddFeed = async (e: React.FormEvent, room: OtaRoomDTO) => {
    e.preventDefault();
    setSubmittingFeed(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/ota/feeds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: room.id,
          channel: newFeedChannel,
          label: newFeedLabel.trim() || null,
          url: newFeedUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể thêm kênh iCal mới.");
        return;
      }
      setNotice(
        `Đã thêm kênh ${CHANNEL_LABELS[newFeedChannel]} cho phòng ${room.roomNumber}.`
      );
      setAddingRoomId(null);
      setNewFeedLabel("");
      setNewFeedUrl("");
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ khi thêm kênh iCal.");
    } finally {
      setSubmittingFeed(false);
    }
  };

  const handleToggleFeed = async (feed: OtaFeedDTO, roomNumber: string) => {
    setBusyFeedId(feed.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/ota/feeds/${feed.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !feed.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật trạng thái kênh iCal.");
        return;
      }
      setNotice(
        `${!feed.isActive ? "Đã bật" : "Đã tạm tắt"} kênh ${CHANNEL_LABELS[feed.channel]} của phòng ${roomNumber}.`
      );
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ khi cập nhật kênh iCal.");
    } finally {
      setBusyFeedId(null);
    }
  };

  const handleDeleteFeed = async (feed: OtaFeedDTO, roomNumber: string) => {
    if (
      !window.confirm(
        `Xóa liên kết kênh ${CHANNEL_LABELS[feed.channel]} của phòng ${roomNumber}?`
      )
    ) {
      return;
    }
    setBusyFeedId(feed.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/ota/feeds/${feed.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể xóa kênh iCal.");
        return;
      }
      setNotice(
        `Đã xóa kênh ${CHANNEL_LABELS[feed.channel]} của phòng ${roomNumber}.`
      );
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ khi xóa kênh iCal.");
    } finally {
      setBusyFeedId(null);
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

  const totalFeedsCount = rooms.reduce(
    (sum, r) => sum + r.icalFeeds.length + (r.icalImportUrl ? 1 : 0),
    0
  );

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
                  Cài đặt đồng bộ OTA đa kênh (iCal 2 chiều)
                </h1>
                <p className="text-xs text-muted-foreground">
                  Gắn nhiều kênh iCal (Booking.com, Agoda, Airbnb) cho từng phòng
                  và sao chép liên kết xuất lịch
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

          {/* Danh sách cấu hình đa kênh theo từng phòng */}
          <section className="overflow-hidden rounded-lg border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <div>
                <h2 className="text-base font-semibold">
                  Danh sách liên kết iCal ({rooms.length} phòng •{" "}
                  {totalFeedsCount} nguồn nhập)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Mọi liên kết iCal nhập bắt buộc dùng giao thức bảo mật{" "}
                  <code className="rounded bg-muted px-1 py-0.5">https://</code>{" "}
                  (đã bật kiểm tra chống SSRF).
                </p>
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Đang tải danh sách phòng...
              </div>
            ) : rooms.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Chưa có dữ liệu phòng. Vui lòng thêm phòng trong mục Phòng &amp;
                Giá trước.
              </div>
            ) : (
              <div className="divide-y">
                {rooms.map((room) => {
                  const hasSyncSource =
                    room.icalFeeds.some((f) => f.isActive) ||
                    Boolean(room.icalImportUrl);
                  const isAddingHere = addingRoomId === room.id;

                  return (
                    <div
                      key={room.id}
                      className="space-y-3 p-4 transition-colors hover:bg-secondary/10"
                    >
                      {/* Hàng đầu: thông tin phòng & thao tác nhanh */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-primary/10 px-2.5 py-1 text-sm font-bold text-primary">
                            Phòng {room.roomNumber}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {room.roomType.name} • {room.zone}
                          </span>
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                            {room.icalFeeds.length} kênh đa luồng
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              isAddingHere
                                ? setAddingRoomId(null)
                                : openAddFeedForm(room.id)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10"
                          >
                            {isAddingHere ? (
                              <>
                                <X className="h-3.5 w-3.5" />
                                Đóng
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" />
                                Thêm kênh iCal
                              </>
                            )}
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
                            disabled={syncingId === room.id || !hasSyncSource}
                            title={
                              hasSyncSource
                                ? "Đồng bộ phòng này ngay"
                                : "Hãy thêm ít nhất 1 kênh iCal đang bật trước"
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
                      </div>

                      {/* Danh sách các kênh iCal đa luồng (RoomIcalFeed) */}
                      {room.icalFeeds.length > 0 && (
                        <div className="space-y-2 rounded-md border bg-background/60 p-2.5">
                          {room.icalFeeds.map((feed) => (
                            <div
                              key={feed.id}
                              className={cn(
                                "flex flex-col gap-2 rounded-md border bg-card px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between",
                                !feed.isActive && "opacity-60"
                              )}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                                      CHANNEL_BADGE_CLASSES[feed.channel]
                                    )}
                                  >
                                    {CHANNEL_LABELS[feed.channel]}
                                  </span>
                                  {feed.label && (
                                    <span className="font-medium text-foreground">
                                      {feed.label}
                                    </span>
                                  )}
                                  {!feed.isActive && (
                                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                      Đang tắt
                                    </span>
                                  )}
                                  {feed.lastStatus && (
                                    <span
                                      className={cn(
                                        "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                        SYNC_STATUS_BADGE[feed.lastStatus]
                                      )}
                                    >
                                      {SYNC_STATUS_LABEL[feed.lastStatus]}
                                    </span>
                                  )}
                                  {feed.lastSyncedAt && (
                                    <span className="text-[11px] text-muted-foreground">
                                      • {formatDateTime(feed.lastSyncedAt)}
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="flex items-center gap-1 truncate text-muted-foreground"
                                  title={feed.url}
                                >
                                  <Link2 className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{feed.url}</span>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyFeedId === feed.id}
                                  onClick={() =>
                                    handleToggleFeed(feed, room.roomNumber)
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium disabled:opacity-50",
                                    feed.isActive
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      : "bg-muted text-muted-foreground hover:bg-secondary"
                                  )}
                                  title={
                                    feed.isActive
                                      ? "Tạm tắt đồng bộ kênh này"
                                      : "Bật lại đồng bộ kênh này"
                                  }
                                >
                                  <Power className="h-3 w-3" />
                                  {feed.isActive ? "Đang bật" : "Đã tắt"}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyFeedId === feed.id}
                                  onClick={() =>
                                    handleDeleteFeed(feed, room.roomNumber)
                                  }
                                  className="rounded p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                  title="Xóa kênh iCal này"
                                  aria-label="Xóa kênh iCal"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Form thêm kênh iCal mới cho phòng này */}
                      {isAddingHere && (
                        <form
                          onSubmit={(e) => handleAddFeed(e, room)}
                          className="grid grid-cols-1 gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 sm:grid-cols-12"
                        >
                          <select
                            value={newFeedChannel}
                            onChange={(e) =>
                              setNewFeedChannel(e.target.value as IcalChannel)
                            }
                            aria-label="Chọn kênh OTA"
                            className="rounded-md border bg-background px-2.5 py-2 text-xs font-medium sm:col-span-2"
                          >
                            <option value="BOOKING_COM">Booking.com</option>
                            <option value="AGODA">Agoda</option>
                            <option value="AIRBNB">Airbnb</option>
                            <option value="OTHER">Kênh khác</option>
                          </select>
                          <input
                            type="text"
                            value={newFeedLabel}
                            onChange={(e) => setNewFeedLabel(e.target.value)}
                            placeholder="Nhãn gợi nhớ (tùy chọn)"
                            className="rounded-md border bg-background px-2.5 py-2 text-xs sm:col-span-3"
                          />
                          <input
                            type="url"
                            required
                            value={newFeedUrl}
                            onChange={(e) => setNewFeedUrl(e.target.value)}
                            placeholder="https://admin.booking.com/.../ical.ics"
                            className="rounded-md border bg-background px-2.5 py-2 text-xs sm:col-span-5"
                          />
                          <button
                            type="submit"
                            disabled={submittingFeed}
                            className="inline-flex items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 sm:col-span-2"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {submittingFeed ? "Đang thêm..." : "Lưu kênh"}
                          </button>
                        </form>
                      )}

                      {/* Liên kết iCal mặc định cũ (tương thích ngược) */}
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <span className="shrink-0 text-xs text-muted-foreground sm:w-44">
                          Link iCal mặc định (Booking):
                        </span>
                        <div className="flex flex-1 items-center gap-2">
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
                            className="w-full rounded-md border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveLegacyUrl(room)}
                            disabled={savingId === room.id}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-60"
                          >
                            <Save className="h-3.5 w-3.5" />
                            {savingId === room.id ? "Đang lưu" : "Lưu"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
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
