import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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

export async function getCurrentUserRole(): Promise<{
  email: string;
  role: UserRole;
} | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) return null;

  const dbUser = await prisma.user.findUnique({
    where: { email: user.email },
    select: { email: true, role: true },
  });

  if (dbUser) return dbUser;

  // CHỈ tin cậy app_metadata.role (không fallback sang user_metadata.role).
  const metaRole = normalizeUserRole(user.app_metadata?.role);

  return {
    email: user.email,
    role: metaRole ?? UserRole.RECEPTIONIST,
  };
}

export function isManagerOrAdmin(role: UserRole | string | undefined): boolean {
  const normalized = normalizeUserRole(role);
  return normalized === UserRole.ADMIN || normalized === UserRole.MANAGER;
}
