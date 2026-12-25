import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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

  const rawMetaRole =
    (user.app_metadata?.role as string | undefined) ??
    (user.user_metadata?.role as string | undefined);
  const metaRole = rawMetaRole?.trim().toUpperCase();

  if (
    metaRole === UserRole.ADMIN ||
    metaRole === UserRole.MANAGER ||
    metaRole === UserRole.RECEPTIONIST
  ) {
    return { email: user.email, role: metaRole };
  }

  return { email: user.email, role: UserRole.RECEPTIONIST };
}

export function isManagerOrAdmin(role: UserRole | string | undefined): boolean {
  const normalized = role?.trim().toUpperCase();
  return normalized === UserRole.ADMIN || normalized === UserRole.MANAGER;
}
