"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  ClipboardList,
  Clock,
  Download,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from "lucide-react";
import type { CashDirection, PaymentMethod } from "@prisma/client";
import { PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { getDefaultCutoffStartLocalValue } from "@/lib/business-day";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

interface CashTransactionDTO {
  id: string;
  direction: CashDirection;
  category: string;
  amount: number;
  method: PaymentMethod;
  note: string | null;
  occurredAt: string;
  createdBy: string | null;
}

interface BookingPaymentDTO {
  id: string;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  note: string | null;
  booking: {
    bookingCode: string;
    room: { roomNumber: string };
    guest: { fullName: string };
  };
}

interface ShiftHandoverDTO {
  id: string;
  shiftName: string;
  staffName: string;
  openedAt: string;
  closedAt: string;
  cashTotal: number;
  bankTransferTotal: number;
  cardTotal: number;
  otaCollectTotal: number;
  expenseCashTotal: number;
  openingCash: number;
  closingCash: number;
  note: string | null;
}

interface CashbookResponse {
  range: "daily17" | "today" | "month";
  windowLabel?: string;
  summary: {
    bookingIncomeTotal: number;
    otherIncomeTotal: number;
    totalIncome: number;
    expenseTotal: number;
    netCashFlow: number;
    expenseCashTotal: number;
    expectedCashInDrawer: number;
    bookingIncomeByMethod: Record<PaymentMethod, number>;
  };
  transactions: CashTransactionDTO[];
  payments: BookingPaymentDTO[];
  handovers: ShiftHandoverDTO[];
}

const EXPENSE_PRESETS = [
  "Điện nước",
  "Giặt ủi",
  "Vật tư buồng phòng",
  "Sửa chữa bảo trì",
  "Hoa hồng / Marketing",
  "Chi khác",
];

const INCOME_PRESETS = [
  "Thu dịch vụ lẻ",
  "Thu bán nước / minibar",
  "Thu đền bù hư hỏng",
  "Thu khác",
];

export function CashbookClient() {
  const [range, setRange] = useState<"daily17" | "today" | "month">("daily17");
  const [data, setData] = useState<CashbookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Form phiếu thu/chi
  const [direction, setDirection] = useState<CashDirection>("EXPENSE");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [note, setNote] = useState("");

  // Form chốt ca (mặc định đúng 17:00 hôm qua theo giờ Việt Nam Asia/Ho_Chi_Minh)
  const [shiftName, setShiftName] = useState("Chốt 17:00 hàng ngày");
  const [staffName, setStaffName] = useState("");
  const [openedAt, setOpenedAt] = useState(getDefaultCutoffStartLocalValue);
  const [openingCash, setOpeningCash] = useState(0);
  const [closingCash, setClosingCash] = useState(0);
  const [shiftNote, setShiftNote] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/cashbook?range=${range}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể tải dữ liệu sổ Thu – Chi.");
        return;
      }
      setData(json as CashbookResponse);
    } catch {
      setError("Không thể kết nối cơ sở dữ liệu.");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/cashbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction,
          category,
          amount,
          method,
          note: note || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể lưu phiếu Thu – Chi.");
        return;
      }
      setCategory("");
      setAmount(0);
      setNote("");
      setNotice(
        direction === "INCOME" ? "Đã lưu phiếu thu." : "Đã lưu phiếu chi."
      );
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTransaction = async (item: CashTransactionDTO) => {
    if (!window.confirm(`Xóa phiếu "${item.category}" (${formatCurrency(item.amount)})?`)) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/cashbook/${item.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Không thể xóa phiếu.");
      return;
    }
    setNotice("Đã xóa phiếu Thu – Chi.");
    await loadData();
  };

  const handleCreateHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/cashbook/handovers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shiftName,
          staffName,
          openedAt,
          openingCash,
          closingCash,
          note: shiftNote || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể lưu biên bản chốt ca.");
        return;
      }
      setStaffName("");
      setShiftNote("");
      setNotice(`Đã chốt ${shiftName} thành công.`);
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const presets = direction === "EXPENSE" ? EXPENSE_PRESETS : INCOME_PRESETS;

  return (
    <AppShell>
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <Wallet className="h-5 w-5 text-primary" />
              Sổ Thu – Chi & Chốt ca lễ tân
            </h1>
            <p className="text-xs text-muted-foreground">
              {data?.windowLabel
                ? `Chu kỳ đang xem: ${data.windowLabel} (Asia/Ho_Chi_Minh)`
                : "Theo dõi dòng tiền thực tế, chi phí vận hành và chốt 17:00 hàng ngày"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border bg-secondary/40 p-0.5">
              <button
                type="button"
                onClick={() => setRange("daily17")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium sm:text-sm",
                  range === "daily17"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Clock className="h-3.5 w-3.5" />
                Chốt 17:00
              </button>
              <button
                type="button"
                onClick={() => setRange("today")}
                className={cn(
                  "rounded px-2.5 py-1.5 text-xs font-medium sm:text-sm",
                  range === "today"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                0h–24h
              </button>
              <button
                type="button"
                onClick={() => setRange("month")}
                className={cn(
                  "rounded px-2.5 py-1.5 text-xs font-medium sm:text-sm",
                  range === "month"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                30 ngày
              </button>
            </div>
            <a
              href={`/api/exports/cashbook?range=${range}`}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium hover:bg-muted sm:text-sm"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Xuất Excel/CSV</span>
            </a>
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

        {data && (
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="text-xs font-medium text-muted-foreground">
                Tổng thu
              </div>
              <div className="mt-1.5 text-xl font-bold text-emerald-700 sm:text-2xl">
                {formatCurrency(data.summary.totalIncome)}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Phòng: {formatCurrency(data.summary.bookingIncomeTotal)} • Khác:{" "}
                {formatCurrency(data.summary.otherIncomeTotal)}
              </p>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="text-xs font-medium text-muted-foreground">
                Tổng chi
              </div>
              <div className="mt-1.5 text-xl font-bold text-rose-600 sm:text-2xl">
                {formatCurrency(data.summary.expenseTotal)}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Chi tiền mặt: {formatCurrency(data.summary.expenseCashTotal)}
              </p>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="text-xs font-medium text-muted-foreground">
                Dòng tiền ròng
              </div>
              <div
                className={cn(
                  "mt-1.5 text-xl font-bold sm:text-2xl",
                  data.summary.netCashFlow >= 0
                    ? "text-primary"
                    : "text-rose-600"
                )}
              >
                {formatCurrency(data.summary.netCashFlow)}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Tổng thu trừ tổng chi
              </p>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="text-xs font-medium text-muted-foreground">
                Tiền mặt dự kiến trong két
              </div>
              <div className="mt-1.5 text-xl font-bold text-foreground sm:text-2xl">
                {formatCurrency(data.summary.expectedCashInDrawer)}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                (Chưa cộng tiền mặt đầu ca)
              </p>
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Lập phiếu Thu / Chi */}
          <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="mb-3 text-base font-semibold">Lập phiếu Thu – Chi</h2>
            <form onSubmit={handleCreateTransaction} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDirection("EXPENSE")}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-sm font-medium",
                    direction === "EXPENSE"
                      ? "border-rose-300 bg-rose-50 text-rose-700"
                      : "hover:bg-muted"
                  )}
                >
                  <ArrowUpCircle className="h-4 w-4" />
                  Phiếu chi
                </button>
                <button
                  type="button"
                  onClick={() => setDirection("INCOME")}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-sm font-medium",
                    direction === "INCOME"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                      : "hover:bg-muted"
                  )}
                >
                  <ArrowDownCircle className="h-4 w-4" />
                  Phiếu thu khác
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCategory(p)}
                    className="rounded-full border bg-secondary/40 px-2.5 py-1 text-xs hover:bg-muted"
                  >
                    {p}
                  </button>
                ))}
              </div>

              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Danh mục thu / chi"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  min={1}
                  step={1000}
                  value={amount || ""}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  placeholder="Số tiền (₫)"
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                />
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú chi tiết (tùy chọn)"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />

              <button
                type="submit"
                disabled={saving}
                className={cn(
                  "inline-flex w-full items-center justify-center gap-1.5 rounded-md py-2.5 text-sm font-semibold text-white disabled:opacity-60",
                  direction === "EXPENSE"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                )}
              >
                <Plus className="h-4 w-4" />
                {direction === "EXPENSE" ? "Lưu phiếu chi" : "Lưu phiếu thu"}
              </button>
            </form>
          </section>

          {/* Chốt ca lễ tân */}
          <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
              <ClipboardList className="h-4 w-4 text-primary" />
              Chốt ca bàn giao lễ tân
            </h2>
            <form onSubmit={handleCreateHandover} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={shiftName}
                  onChange={(e) => setShiftName(e.target.value)}
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                >
                  <option value="Ca sáng">Ca sáng (06:00–14:00)</option>
                  <option value="Ca chiều">Ca chiều (14:00–22:00)</option>
                  <option value="Ca đêm">Ca đêm (22:00–06:00)</option>
                </select>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Nhân viên bàn giao"
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">
                  Thời điểm bắt đầu ca
                </label>
                <input
                  type="datetime-local"
                  required
                  value={openedAt}
                  onChange={(e) => setOpenedAt(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">
                    Tiền mặt đầu ca (₫)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={openingCash}
                    onChange={(e) => setOpeningCash(Number(e.target.value))}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">
                    Tiền mặt bàn giao thực tế (₫)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={closingCash}
                    onChange={(e) => setClosingCash(Number(e.target.value))}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <input
                type="text"
                value={shiftNote}
                onChange={(e) => setShiftNote(e.target.value)}
                placeholder="Ghi chú bàn giao (chênh lệch tiền, lưu ý ca sau...)"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <ClipboardList className="h-4 w-4" />
                Xác nhận chốt ca
              </button>
            </form>
          </section>
        </div>

        {/* Danh sách phiếu Thu – Chi */}
        <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <div className="border-b px-4 py-3 sm:px-5">
            <h2 className="text-base font-semibold">
              Nhật ký Thu – Chi ngoài tiền phòng ({data?.transactions.length ?? 0})
            </h2>
          </div>
          {!data || data.transactions.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Chưa có phiếu thu/chi nào trong khoảng thời gian đã chọn.
            </p>
          ) : (
            <div className="divide-y">
              {data.transactions.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm sm:px-5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          item.direction === "INCOME"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        )}
                      >
                        {item.direction === "INCOME" ? "Thu" : "Chi"}
                      </span>
                      <span className="font-semibold">{item.category}</span>
                      <span className="text-xs text-muted-foreground">
                        • {PAYMENT_METHOD_LABELS[item.method]}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {formatDateTime(item.occurredAt)}
                      {item.note ? ` • ${item.note}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "font-bold",
                        item.direction === "INCOME"
                          ? "text-emerald-700"
                          : "text-rose-600"
                      )}
                    >
                      {item.direction === "INCOME" ? "+" : "-"}
                      {formatCurrency(item.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTransaction(item)}
                      className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                      title="Xóa phiếu"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Lịch sử chốt ca */}
        {data && data.handovers.length > 0 && (
          <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <div className="border-b px-4 py-3 sm:px-5">
              <h2 className="text-base font-semibold">
                Lịch sử biên bản chốt ca gần nhất
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Ca / Nhân viên</th>
                    <th className="px-3 py-2.5">Chốt lúc</th>
                    <th className="px-3 py-2.5 text-right">Thu TM</th>
                    <th className="px-3 py-2.5 text-right">Thu CK</th>
                    <th className="px-3 py-2.5 text-right">Chi TM</th>
                    <th className="px-4 py-2.5 text-right">Bàn giao TM</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.handovers.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold">{h.shiftName}</div>
                        <div className="text-xs text-muted-foreground">
                          {h.staffName}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {formatDateTime(h.closedAt)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium text-emerald-700">
                        {formatCurrency(h.cashTotal)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatCurrency(h.bankTransferTotal)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-rose-600">
                        {formatCurrency(h.expenseCashTotal)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold">
                        {formatCurrency(h.closingCash)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </AppShell>
  );
}
