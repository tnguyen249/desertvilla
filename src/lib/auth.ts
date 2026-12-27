import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getLocalSessionEmail } from "@/lib/local-auth";

export interface CurrentUserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export function isAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function normalizeUserRole(raw: unknown): UserRole | null {
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (
    upper === UserRole.ADMIN ||
    upper === UserRole.MANAGER ||
    upper === UserRole.RECEPTIONIST
  ) {
    return upper;
  }
  return null;
}

export async function getCurrentUserProfile(): Promise<CurrentUserProfile | null> {
  // Chế độ chạy thử cục bộ: khi chưa cấu hình Supabase Auth, đọc phiên từ cookie cục bộ đã ký HMAC
  if (!isAuthConfigured()) {
    const localEmail = await getLocalSessionEmail();
    if (!localEmail) return null;

    const dbUser = await prisma.user.findFirst({
      where: {
        email: { equals: localEmail, mode: "insensitive" },
        isActive: true,
      },
      select: { id: true, email: true, name: true, role: true },
    });

    return dbUser ?? null;
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) return null;

  const dbUser = await prisma.user.findFirst({
    where: { email: { equals: user.email, mode: "insensitive" } },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });

  if (dbUser) {
    if (!dbUser.isActive) return null;
    return {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
    };
  }

  // CHỈ tin cậy app_metadata.role (do server/admin quản lý). Tuyệt đối không đọc user_metadata.role.
  const metaRole = normalizeUserRole(user.app_metadata?.role);

  const fallbackName =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    user.email.split("@")[0] ??
    "Nhân viên";

  return {
    id: user.id,
    email: user.email,
    name: fallbackName,
    role: metaRole ?? UserRole.RECEPTIONIST,
  };
}

export async function getCurrentUserRole(): Promise<{
  id: string;
  email: string;
  role: UserRole;
} | null> {
  const profile = await getCurrentUserProfile();
  if (!profile) return null;
  return { id: profile.id, email: profile.email, role: profile.role };
}

export function isManagerOrAdmin(role: UserRole | string | undefined): boolean {
  const normalized = normalizeUserRole(role);
  return normalized === UserRole.ADMIN || normalized === UserRole.MANAGER;
}

/**
 * Kiểm tra quyền tầng API (defense-in-depth, không chỉ phụ thuộc middleware).
 * Trả về `{ ok: true, user }` nếu hợp lệ, ngược lại trả về `NextResponse` lỗi 401/403.
 */
export async function checkPrivilegedApiAccess(): Promise<
  | { ok: true; user: { id: string; email: string; role: UserRole } | null }
  | { ok: false; status: 401 | 403; error: string }
> {
  const user = await getCurrentUserRole();
  if (isAuthConfigured() && !user) {
    return {
      ok: false,
      status: 401,
      error: "Vui lòng đăng nhập để thực hiện thao tác này.",
    };
  }
  if (user && !isManagerOrAdmin(user.role)) {
    return {
      ok: false,
      status: 403,
      error:
        "Bạn không có quyền truy cập chức năng này (chỉ dành cho Quản lý / Quản trị viên).",
    };
  }
  return { ok: true, user };
}
