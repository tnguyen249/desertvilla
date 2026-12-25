"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  History,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import type { UserRole } from "@prisma/client";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";
import { UserSessionBar } from "@/components/auth/UserSessionBar";

interface UserDTO {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

interface AuditLogDTO {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
}

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Quản trị viên",
  MANAGER: "Quản lý",
  RECEPTIONIST: "Lễ tân",
};

const ENTITY_LABELS: Record<string, string> = {
  ALL: "Tất cả",
  BOOKING: "Đặt phòng",
  PAYMENT: "Thanh toán",
  EXTRA_CHARGE: "Phụ thu",
  CASH_TRANSACTION: "Thu – Chi",
  USER: "Nhân viên",
  OTA_FEED: "Đồng bộ OTA",
};

export function UsersAuditClient() {
  const [tab, setTab] = useState<"users" | "audit">("users");
  const [users, setUsers] = useState<UserDTO[]>([]);
  const [logs, setLogs] = useState<AuditLogDTO[]>([]);
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Form thêm nhân viên
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>("RECEPTIONIST");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, logsRes] = await Promise.all([
        fetch("/api/users", { cache: "no-store" }),
        fetch(`/api/audit-logs?entityType=${encodeURIComponent(entityFilter)}`, {
          cache: "no-store",
        }),
      ]);
      const usersJson = await usersRes.json();
      const logsJson = await logsRes.json();
      if (!usersRes.ok) {
        setError(usersJson.error ?? "Không thể tải danh sách nhân viên.");
        return;
      }
      if (!logsRes.ok) {
        setError(logsJson.error ?? "Không thể tải nhật ký thao tác.");
        return;
      }
      setUsers(usersJson as UserDTO[]);
      setLogs((logsJson.logs ?? []) as AuditLogDTO[]);
    } catch {
      setError("Không thể kết nối cơ sở dữ liệu.");
    } finally {
      setLoading(false);
    }
  }, [entityFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Không thể thêm nhân viên.");
        return;
      }
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setShowNewPassword(false);
      const syncHint = json.authSynced
        ? "Đã đồng bộ tài khoản đăng nhập Supabase Auth."
        : "Đã lưu mật khẩu bảo mật cục bộ (cấu hình SUPABASE_SERVICE_ROLE_KEY để đồng bộ Supabase Auth).";
      setNotice(
        `Đã thêm nhân viên "${json.name}" (${ROLE_LABELS[json.role as UserRole]}). ${syncHint}`
      );
      await loadData();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (
    user: UserDTO,
    patch: { role?: UserRole; isActive?: boolean },
    msg: string
  ) => {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Không thể cập nhật nhân viên.");
      return;
    }
    setNotice(msg);
    await loadData();
  };

  const handleDeleteUser = async (user: UserDTO) => {
    if (!window.confirm(`Xóa tài khoản nhân viên "${user.name}" (${user.email})?`)) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/users/${user.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Không thể xóa nhân viên.");
      return;
    }
    setNotice(`Đã xóa tài khoản ${user.email}.`);
    await loadData();
  };

  return (
    <AppShell>
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Nhân viên & Nhật ký thao tác
            </h1>
            <p className="text-xs text-muted-foreground">
              Phân quyền tài khoản nhân sự và theo dõi lịch sử thao tác trên hệ thống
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

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        <div className="flex border-b">
          <button
            type="button"
            onClick={() => setTab("users")}
            className={cn(
              "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium",
              tab === "users"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Users className="h-4 w-4" />
            Nhân viên ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={cn(
              "inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium",
              tab === "audit"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <History className="h-4 w-4" />
            Nhật ký thao tác ({logs.length})
          </button>
        </div>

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

        {tab === "users" ? (
          <section className="space-y-4">
            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 gap-2.5 rounded-xl border bg-card p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
            >
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Họ tên nhân viên"
                className="rounded-md border bg-background px-3 py-2 text-sm"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email đăng nhập"
                className="rounded-md border bg-background px-3 py-2 text-sm"
              />
              <div className="relative">
                <input
                  type={showNewPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu (≥ 6 ký tự)"
                  className="w-full rounded-md border bg-background py-2 pl-3 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label={showNewPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  title={showNewPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="RECEPTIONIST">Lễ tân</option>
                <option value="MANAGER">Quản lý</option>
                <option value="ADMIN">Quản trị viên</option>
              </select>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                Thêm nhân viên
              </button>
            </form>

            <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Nhân viên</th>
                      <th className="px-3 py-2.5">Vai trò</th>
                      <th className="px-3 py-2.5">Trạng thái</th>
                      <th className="px-4 py-2.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {users.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="p-6 text-center text-muted-foreground"
                        >
                          Chưa có tài khoản nhân viên trong bảng phân quyền.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-3">
                            <div className="font-semibold">{u.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {u.email}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <select
                              value={u.role}
                              onChange={(e) =>
                                handleUpdateUser(
                                  u,
                                  { role: e.target.value as UserRole },
                                  `Đã đổi vai trò của ${u.name} sang ${ROLE_LABELS[e.target.value as UserRole]}.`
                                )
                              }
                              className="rounded border bg-background px-2 py-1 text-xs font-medium"
                            >
                              <option value="RECEPTIONIST">Lễ tân</option>
                              <option value="MANAGER">Quản lý</option>
                              <option value="ADMIN">Quản trị viên</option>
                            </select>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={cn(
                                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                                u.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-200 text-slate-700"
                              )}
                            >
                              {u.isActive ? "Đang hoạt động" : "Tạm khóa"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateUser(
                                    u,
                                    { isActive: !u.isActive },
                                    u.isActive
                                      ? `Đã tạm khóa tài khoản ${u.email}.`
                                      : `Đã mở khóa tài khoản ${u.email}.`
                                  )
                                }
                                className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                title={u.isActive ? "Tạm khóa" : "Mở khóa"}
                              >
                                {u.isActive ? (
                                  <Lock className="h-4 w-4" />
                                ) : (
                                  <Unlock className="h-4 w-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                                title="Xóa tài khoản"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : (
          <section className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(ENTITY_LABELS).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setEntityFilter(key)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-medium",
                    entityFilter === key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:bg-muted"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
              {logs.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  Chưa có nhật ký thao tác nào.
                </p>
              ) : (
                <div className="divide-y">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-secondary px-2 py-0.5 text-[10px] font-semibold uppercase text-secondary-foreground">
                            {ENTITY_LABELS[log.entityType] ?? log.entityType}
                          </span>
                          <span className="font-medium text-foreground">
                            {log.summary}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Người thực hiện: {log.actorEmail} • Mã hành động:{" "}
                          {log.action}
                        </div>
                      </div>
                      <div className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(log.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </AppShell>
  );
}
