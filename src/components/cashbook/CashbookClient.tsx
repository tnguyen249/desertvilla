"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Camera,
  ClipboardList,
  Clock,
  Download,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from "lucide-react";
import type { CashDirection, PaymentMethod } from "@prisma/client";
import { PAYMENT_METHOD_LABELS, VND_DENOMINATIONS } from "@/lib/constants";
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
  receiptImageUrl?: string | null;
  isBackdated?: boolean;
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
  expectedCash?: number;
  closingCash: number;
  variance?: number;
  note: string | null;
}

interface CashbookResponse {
  range: "daily17" | "today" | "month";
  windowLabel?: string;
  isBlindClose?: boolean;
  summary: {
    bookingIncomeTotal: number;
    otherIncomeTotal: number;
    totalIncome: number;
    expenseTotal: number;
    netCashFlow: number;
    expenseCashTotal: number;
    expectedCashInDrawer: number | null;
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
  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);

  // Form chốt ca (mặc định đúng 17:00 hôm qua theo giờ Việt Nam Asia/Ho_Chi_Minh)
  const [shiftName, setShiftName] = useState("Chốt 17:00 hàng ngày");
  const [staffName, setStaffName] = useState("");
  const [openedAt, setOpenedAt] = useState(getDefaultCutoffStartLocalValue);
  const [openingCash, setOpeningCash] = useState(0);
  const [closingCash, setClosingCash] = useState(0);
  const [denominations, setDenominations] = useState<Record<string, number>>({});
  const [lastHandoverResult, setLastHandoverResult] = useState<{
    expectedCash: number;
    closingCash: number;
    variance: number;
  } | null>(null);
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

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setError("Ảnh chứng từ quá lớn (tối đa 2,5MB). Vui lòng chụp lại nhỏ hơn.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptImageUrl(String(reader.result ?? ""));
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (direction === "EXPENSE" && !receiptImageUrl) {
      setError(
        "Phiếu chi bắt buộc phải chụp/đính kèm ảnh hóa đơn hoặc biên lai gốc."
      );
      return;
    }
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
          receiptImageUrl: receiptImageUrl || null,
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
      setReceiptImageUrl(null);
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
      const hasDenoms = Object.values(denominations).some((v) => v > 0);
      const res = await fetch("/api/cashbook/handovers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shiftName,
          staffName,
          openedAt,
          openingCash,
          closingCash,
          ...(hasDenoms ? { denominations } : {}),
          note: shiftNote || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể lưu biên bản chốt ca.");
        return;
      }
      setLastHandoverResult({
        expectedCash: Number(json.expectedCash ?? 0),
        closingCash: Number(json.closingCash ?? closingCash),
        variance: Number(json.variance ?? 0),
      });
      setStaffName("");
      setShiftNote("");
      setDenominations({});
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
                {data.summary.expectedCashInDrawer !== null
                  ? formatCurrency(data.summary.expectedCashInDrawer)
                  : "Ẩn (Chốt ca mù)"}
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
                  step={1}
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

              {direction === "EXPENSE" && (
                <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-rose-800">
                      Ảnh hóa đơn / biên lai gốc (Bắt buộc)
                    </span>
                    {receiptImageUrl && (
                      <button
                        type="button"
                        onClick={() => setReceiptImageUrl(null)}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Xóa ảnh
                      </button>
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-background px-3 py-2 text-xs font-medium hover:bg-muted">
                    <Camera className="h-4 w-4 text-rose-600" />
                    {receiptImageUrl ? "Chụp / đổi ảnh chứng từ" : "Chụp ảnh hóa đơn chi"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleReceiptChange}
                      className="hidden"
                    />
                  </label>
                  {receiptImageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={receiptImageUrl}
                      alt="Ảnh hóa đơn chi"
                      className="h-24 w-auto rounded-md border object-cover"
                    />
                  )}
                </div>
              )}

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
                    step={1}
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
                    step={1}
                    value={closingCash}
                    onChange={(e) => setClosingCash(Number(e.target.value))}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-lg border bg-secondary/20 p-3">
                <div className="text-xs font-semibold text-foreground">
                  Bảng đếm tiền mặt theo mệnh giá (Chốt ca mù)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {VND_DENOMINATIONS.map((denom) => {
                    const count = denominations[String(denom)] ?? 0;
                    return (
                      <label
                        key={denom}
                        className="flex flex-col gap-0.5 text-[11px] text-muted-foreground"
                      >
                        <span>{denom.toLocaleString("vi-VN")} ₫</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={count || ""}
                          onChange={(e) => {
                            const nextCount = Math.max(
                              0,
                              Math.floor(Number(e.target.value) || 0)
                            );
                            const next = {
                              ...denominations,
                              [String(denom)]: nextCount,
                            };
                            setDenominations(next);
                            const sum = VND_DENOMINATIONS.reduce(
                              (acc, d) => acc + d * (next[String(d)] ?? 0),
                              0
                            );
                            setClosingCash(sum);
                          }}
                          placeholder="0 tờ"
                          className="rounded border bg-background px-2 py-1 text-xs text-foreground"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {lastHandoverResult && (
                <div
                  className={cn(
                    "rounded-lg border p-3 text-xs",
                    lastHandoverResult.variance === 0
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-amber-300 bg-amber-50 text-amber-900"
                  )}
                >
                  <div className="font-semibold">Kết quả đối chiếu chốt ca:</div>
                  <div className="mt-1 flex flex-wrap justify-between gap-2">
                    <span>
                      Thực đếm: <strong>{formatCurrency(lastHandoverResult.closingCash)}</strong>
                    </span>
                    <span>
                      Lý thuyết: <strong>{formatCurrency(lastHandoverResult.expectedCash)}</strong>
                    </span>
                    <span>
                      Chênh lệch:{" "}
                      <strong>
                        {lastHandoverResult.variance > 0 ? "+" : ""}
                        {formatCurrency(lastHandoverResult.variance)}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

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
                      {item.isBackdated && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Lùi ngày
                        </span>
                      )}
                      {item.receiptImageUrl && (
                        <a
                          href={item.receiptImageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <ImageIcon className="h-3 w-3" />
                          Chứng từ
                        </a>
                      )}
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
