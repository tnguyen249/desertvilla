import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { UserRole } from "@prisma/client";

const BAN_DURATION_LOCKED = "876000h"; // ~100 năm

export function createSupabaseAdminClient(): SupabaseClient | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function findSupabaseAuthUserByEmail(
  supabaseAdmin: SupabaseClient,
  email: string
): Promise<User | null> {
  const normalized = email.trim().toLowerCase();
  let page = 1;
  const perPage = 200;

  while (page <= 20) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) {
      throw new Error(`Không thể tra cứu tài khoản Supabase Auth: ${error.message}`);
    }
    const users = data?.users ?? [];
    const found = users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === normalized
    );
    if (found) return found;
    if (users.length < perPage) break;
    page += 1;
  }

  return null;
}

export async function syncSupabaseAuthUserUpdate(params: {
  email: string;
  name?: string;
  role?: UserRole;
  isActive?: boolean;
  password?: string;
}): Promise<{ synced: boolean; error?: string }> {
  const supabaseAdmin = createSupabaseAdminClient();
  if (!supabaseAdmin) return { synced: false };

  try {
    const existing = await findSupabaseAuthUserByEmail(
      supabaseAdmin,
      params.email
    );

    if (!existing) {
      // Nếu chưa tồn tại trên Supabase Auth nhưng có cấp mật khẩu mới -> tạo luôn
      if (params.password) {
        const { error } = await supabaseAdmin.auth.admin.createUser({
          email: params.email.trim().toLowerCase(),
          password: params.password,
          email_confirm: true,
          app_metadata: params.role ? { role: params.role } : undefined,
          user_metadata: params.name ? { full_name: params.name } : undefined,
        });
        if (error) {
          return { synced: false, error: error.message };
        }
        return { synced: true };
      }
      return { synced: false };
    }

    const updatePayload: {
      password?: string;
      email_confirm?: boolean;
      ban_duration?: string;
      app_metadata?: Record<string, unknown>;
      user_metadata?: Record<string, unknown>;
    } = {};

    if (params.password) {
      updatePayload.password = params.password;
      updatePayload.email_confirm = true;
    }

    if (params.role !== undefined) {
      updatePayload.app_metadata = {
        ...(existing.app_metadata ?? {}),
        role: params.role,
      };
    }

    if (params.name !== undefined) {
      updatePayload.user_metadata = {
        ...(existing.user_metadata ?? {}),
        full_name: params.name,
      };
    }

    if (params.isActive !== undefined) {
      updatePayload.ban_duration = params.isActive
        ? "none"
        : BAN_DURATION_LOCKED;
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(
      existing.id,
      updatePayload
    );

    if (error) {
      return { synced: false, error: error.message };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : "Lỗi đồng bộ Supabase Auth",
    };
  }
}

export async function deleteSupabaseAuthUserByEmail(
  email: string
): Promise<{ synced: boolean; error?: string }> {
  const supabaseAdmin = createSupabaseAdminClient();
  if (!supabaseAdmin) return { synced: false };

  try {
    const existing = await findSupabaseAuthUserByEmail(supabaseAdmin, email);
    if (!existing) return { synced: true };

    const { error } = await supabaseAdmin.auth.admin.deleteUser(existing.id);
    if (error) {
      return { synced: false, error: error.message };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : "Lỗi xóa Supabase Auth",
    };
  }
}
