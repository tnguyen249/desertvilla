"use client";

import { useCallback, useEffect, useState } from "react";
import { BedDouble, Check, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import type { RoomDTO, RoomTypeDTO } from "@/types/calendar";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

interface RoomTypeWithCount extends RoomTypeDTO {
  _count?: { rooms: number };
}

export function RoomsSettingsClient() {
  const [roomTypes, setRoomTypes] = useState<RoomTypeWithCount[]>([]);
  const [rooms, setRooms] = useState<RoomDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Form thêm hạng phòng
  const [newTypeName, setNewTypeName] = useState("");
  const [newBasePrice, setNewBasePrice] = useState(650000);
  const [newWeekendPrice, setNewWeekendPrice] = useState<string>("");
  const [newMaxGuests, setNewMaxGuests] = useState(2);

  // Sửa inline hạng phòng
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [editTypeName, setEditTypeName] = useState("");
  const [editBasePrice, setEditBasePrice] = useState(0);
  const [editWeekendPrice, setEditWeekendPrice] = useState("");
  const [editMaxGuests, setEditMaxGuests] = useState(2);

  // Form thêm phòng
  const [newRoomNumber, setNewRoomNumber] = useState("");
  const [newRoomZone, setNewRoomZone] = useState("Dãy Vườn");
  const [newRoomTypeId, setNewRoomTypeId] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [typesRes, roomsRes] = await Promise.all([
        fetch("/api/room-types", { cache: "no-store" }),
        fetch("/api/rooms", { cache: "no-store" }),
      ]);
      const typesJson = await typesRes.json();
      const roomsJson = await roomsRes.json();
      if (!typesRes.ok) {
        setError(typesJson.error ?? "Không thể tải danh sách hạng phòng.");
        return;
      }
      if (!roomsRes.ok) {
        setError(roomsJson.error ?? "Không thể tải danh sách phòng.");
        return;
      }
      const typeList = typesJson as RoomTypeWithCount[];
      setRoomTypes(typeList);
      setRooms(roomsJson as RoomDTO[]);
      setNewRoomTypeId((prev) => prev || typeList[0]?.id || "");
    } catch {
      setError("Không thể kết nối cơ sở dữ liệu.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateRoomType = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/room-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newTypeName,
          basePrice: newBasePrice,
          weekendPrice: newWeekendPrice.trim() ? Number(newWeekendPrice) : null,
          maxGuests: newMaxGuests,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tạo hạng phòng.");
        return;
      }
      setNewTypeName("");
      setNewWeekendPrice("");
      setNotice(`Đã thêm hạng phòng "${data.name}".`);
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const startEditType = (rt: RoomTypeWithCount) => {
    setEditingTypeId(rt.id);
    setEditTypeName(rt.name);
    setEditBasePrice(rt.basePrice);
    setEditWeekendPrice(rt.weekendPrice != null ? String(rt.weekendPrice) : "");
    setEditMaxGuests(rt.maxGuests);
  };

  const handleSaveEditType = async (id: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/room-types/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editTypeName,
          basePrice: editBasePrice,
          weekendPrice: editWeekendPrice.trim()
            ? Number(editWeekendPrice)
            : null,
          maxGuests: editMaxGuests,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật hạng phòng.");
        return;
      }
      setEditingTypeId(null);
      setNotice(`Đã cập nhật bảng giá hạng "${data.name}".`);
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteType = async (rt: RoomTypeWithCount) => {
    if (!window.confirm(`Xóa hạng phòng "${rt.name}"?`)) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/room-types/${rt.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Không thể xóa hạng phòng.");
      return;
    }
    setNotice(`Đã xóa hạng phòng "${rt.name}".`);
    await loadData();
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomNumber: newRoomNumber,
          zone: newRoomZone,
          roomTypeId: newRoomTypeId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể thêm phòng mới.");
        return;
      }
      setNewRoomNumber("");
      setNotice(`Đã thêm phòng ${data.roomNumber}.`);
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoom = async (room: RoomDTO) => {
    if (!window.confirm(`Xóa phòng ${room.roomNumber}?`)) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/rooms/${room.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Không thể xóa phòng.");
      return;
    }
    setNotice(`Đã xóa phòng ${room.roomNumber}.`);
    await loadData();
  };

  return (
    <AppShell>
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <BedDouble className="h-5 w-5 text-primary" />
              Quản lý Phòng, Hạng phòng & Bảng giá
            </h1>
            <p className="text-xs text-muted-foreground">
              Cấu hình giá ngày thường, giá cuối tuần và danh sách phòng kinh doanh
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="rounded-md border p-2 hover:bg-muted disabled:opacity-60"
              aria-label="Làm mới"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
            <UserSessionBar compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-5">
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

        {/* Hạng phòng & Bảng giá */}
        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-4">
          <h2 className="text-base font-semibold">
            Hạng phòng & Bảng giá ({roomTypes.length})
          </h2>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Hạng phòng</th>
                  <th className="px-3 py-2.5 text-right">Giá ngày thường</th>
                  <th className="px-3 py-2.5 text-right">Giá cuối tuần</th>
                  <th className="px-3 py-2.5 text-center">Tối đa</th>
                  <th className="px-3 py-2.5 text-center">Số phòng</th>
                  <th className="px-4 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {roomTypes.map((rt) =>
                  editingTypeId === rt.id ? (
                    <tr key={rt.id} className="bg-secondary/20">
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={editTypeName}
                          onChange={(e) => setEditTypeName(e.target.value)}
                          className="w-full rounded border bg-background px-2 py-1 text-sm"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          value={editBasePrice}
                          onChange={(e) =>
                            setEditBasePrice(Number(e.target.value))
                          }
                          className="w-28 rounded border bg-background px-2 py-1 text-right text-sm"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          placeholder="Tùy chọn"
                          value={editWeekendPrice}
                          onChange={(e) => setEditWeekendPrice(e.target.value)}
                          className="w-28 rounded border bg-background px-2 py-1 text-right text-sm"
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={editMaxGuests}
                          onChange={(e) =>
                            setEditMaxGuests(Number(e.target.value))
                          }
                          className="w-16 rounded border bg-background px-2 py-1 text-center text-sm"
                        />
                      </td>
                      <td className="px-3 py-2 text-center text-muted-foreground">
                        {rt._count?.rooms ?? 0}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingTypeId(null)}
                            className="rounded border bg-background px-2 py-1 text-xs hover:bg-muted"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSaveEditType(rt.id)}
                            className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground"
                          >
                            <Check className="h-3 w-3" />
                            Lưu
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={rt.id}>
                      <td className="px-4 py-2.5 font-semibold">{rt.name}</td>
                      <td className="px-3 py-2.5 text-right font-medium">
                        {formatCurrency(rt.basePrice)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        {rt.weekendPrice != null
                          ? formatCurrency(rt.weekendPrice)
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {rt.maxGuests} khách
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {rt._count?.rooms ?? 0}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditType(rt)}
                            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="Sửa hạng phòng"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteType(rt)}
                            className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Xóa hạng phòng"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleCreateRoomType}
            className="grid grid-cols-1 gap-2.5 rounded-lg border bg-secondary/20 p-3 sm:grid-cols-5"
          >
            <input
              type="text"
              required
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              placeholder="Tên hạng phòng mới"
              className="rounded-md border bg-background px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="number"
              required
              min={0}
              step={10000}
              value={newBasePrice}
              onChange={(e) => setNewBasePrice(Number(e.target.value))}
              placeholder="Giá ngày thường (₫)"
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              step={10000}
              value={newWeekendPrice}
              onChange={(e) => setNewWeekendPrice(e.target.value)}
              placeholder="Giá cuối tuần (tùy chọn)"
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <input
                type="number"
                required
                min={1}
                max={20}
                value={newMaxGuests}
                onChange={(e) => setNewMaxGuests(Number(e.target.value))}
                className="w-16 rounded-md border bg-background px-2 py-2 text-center text-sm"
                title="Số khách tối đa"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                Thêm
              </button>
            </div>
          </form>
        </section>

        {/* Danh sách phòng */}
        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-4">
          <h2 className="text-base font-semibold">
            Danh sách phòng ({rooms.length} phòng)
          </h2>

          <form
            onSubmit={handleCreateRoom}
            className="grid grid-cols-1 gap-2.5 rounded-lg border bg-secondary/20 p-3 sm:grid-cols-4"
          >
            <input
              type="text"
              required
              value={newRoomNumber}
              onChange={(e) => setNewRoomNumber(e.target.value)}
              placeholder="Số phòng (VD: 121)"
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={newRoomZone}
              onChange={(e) => setNewRoomZone(e.target.value)}
              placeholder="Khu vực / dãy phòng"
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <select
              required
              value={newRoomTypeId}
              onChange={(e) => setNewRoomTypeId(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              {roomTypes.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.name} ({formatCurrency(rt.basePrice)})
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={saving || roomTypes.length === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              Thêm phòng
            </button>
          </form>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => (
              <div
                key={room.id}
                className="flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm"
              >
                <div>
                  <div className="font-bold">Phòng {room.roomNumber}</div>
                  <div className="text-xs text-muted-foreground">
                    {room.roomType.name} • {room.zone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRoom(room)}
                  className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                  title="Xóa phòng"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </main>
    </AppShell>
  );
}
