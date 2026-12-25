import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface CurrentUserProfile {
  email: string;
  name: string;
  role: UserRole;
}

export async function getCurrentUserProfile(): Promise<CurrentUserProfile | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) return null;

  const dbUser = await prisma.user.findFirst({
    where: { email: { equals: user.email, mode: "insensitive" } },
    select: { email: true, name: true, role: true },
  });

  if (dbUser) return dbUser;

  const rawMetaRole =
    (user.app_metadata?.role as string | undefined) ??
    (user.user_metadata?.role as string | undefined);
  const metaRole = rawMetaRole?.trim().toUpperCase();

  const resolvedRole: UserRole =
    metaRole === UserRole.ADMIN ||
    metaRole === UserRole.MANAGER ||
    metaRole === UserRole.RECEPTIONIST
      ? metaRole
      : UserRole.RECEPTIONIST;

  const fallbackName =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    user.email.split("@")[0] ??
    "Nhân viên";

  return {
    email: user.email,
    name: fallbackName,
    role: resolvedRole,
  };
}

export async function getCurrentUserRole(): Promise<{
  email: string;
  role: UserRole;
} | null> {
  const profile = await getCurrentUserProfile();
  if (!profile) return null;
  return { email: profile.email, role: profile.role };
}

export function isManagerOrAdmin(role: UserRole | string | undefined): boolean {
  const normalized = role?.trim().toUpperCase();
  return normalized === UserRole.ADMIN || normalized === UserRole.MANAGER;
}
