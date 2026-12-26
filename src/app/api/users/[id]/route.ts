import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/password";
import { getCurrentUserProfile } from "@/lib/auth";
import {
  deleteSupabaseAuthUserByEmail,
  syncSupabaseAuthUserUpdate,
} from "@/lib/supabase/admin";

const updateUserSchema = z.object({
  name: z.string().trim().min(1, "Họ tên không được để trống.").optional(),
  role: z.enum(["ADMIN", "MANAGER", "RECEPTIONIST"]).optional(),
  isActive: z.boolean().optional(),
  password: z
    .string()
    .min(6, "Mật khẩu mới tối thiểu 6 ký tự.")
    .max(128, "Mật khẩu mới quá dài.")
    .optional(),
});

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      select: USER_PUBLIC_SELECT,
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản nhân viên." },
        { status: 404 }
      );
    }

    const currentUser = await getCurrentUserProfile();
    const isSelf =
      currentUser &&
      currentUser.email.toLowerCase() === existing.email.toLowerCase();

    if (isSelf && parsed.data.isActive === false) {
      return NextResponse.json(
        { error: "Không thể tự tạm khóa tài khoản đang đăng nhập." },
        { status: 400 }
      );
    }

    if (
      isSelf &&
      parsed.data.role !== undefined &&
      parsed.data.role !== "ADMIN" &&
      existing.role === "ADMIN"
    ) {
      return NextResponse.json(
        { error: "Không thể tự hạ quyền Quản trị viên của tài khoản đang đăng nhập." },
        { status: 400 }
      );
    }

    // Đồng bộ ngược sang Supabase Auth (role, isActive, name, password) trước khi lưu DB
    const authSync = await syncSupabaseAuthUserUpdate({
      email: existing.email,
      name: parsed.data.name,
      role: parsed.data.role,
      isActive: parsed.data.isActive,
      password: parsed.data.password,
    });

    if (authSync.error) {
      return NextResponse.json(
        {
          error: `Không thể đồng bộ thay đổi lên Supabase Auth: ${authSync.error}`,
        },
        { status: 400 }
      );
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
        ...(parsed.data.password !== undefined
          ? { passwordHash: hashPassword(parsed.data.password) }
          : {}),
      },
      select: USER_PUBLIC_SELECT,
    });

    const changeParts: string[] = [];
    if (parsed.data.name !== undefined) {
      changeParts.push(`tên: ${updated.name}`);
    }
    if (parsed.data.role !== undefined) {
      changeParts.push(`vai trò: ${updated.role}`);
    }
    if (parsed.data.isActive !== undefined) {
      changeParts.push(
        `trạng thái: ${updated.isActive ? "Hoạt động" : "Tạm khóa"}`
      );
    }
    if (parsed.data.password !== undefined) {
      changeParts.push("đổi mật khẩu đăng nhập");
    }

    await writeAuditLog({
      action:
        parsed.data.password !== undefined && changeParts.length === 1
          ? "USER_PASSWORD_CHANGE"
          : "USER_UPDATE",
      entityType: "USER",
      entityId: updated.id,
      summary: `Cập nhật nhân viên ${updated.email} (${changeParts.join(", ") || "không thay đổi"})`,
    });

    return NextResponse.json({
      ...updated,
      authSynced: authSync.synced,
    });
  } catch (error) {
    console.error("Lỗi cập nhật nhân viên:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin nhân viên." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const existing = await prisma.user.findUnique({
      where: { id },
      select: USER_PUBLIC_SELECT,
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản nhân viên." },
        { status: 404 }
      );
    }

    const currentUser = await getCurrentUserProfile();
    if (
      currentUser &&
      currentUser.email.toLowerCase() === existing.email.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Không thể tự xóa tài khoản đang đăng nhập." },
        { status: 400 }
      );
    }

    const authDelete = await deleteSupabaseAuthUserByEmail(existing.email);
    if (authDelete.error) {
      return NextResponse.json(
        {
          error: `Không thể xóa tài khoản trên Supabase Auth: ${authDelete.error}`,
        },
        { status: 400 }
      );
    }

    const deleted = await prisma.user.delete({ where: { id } });

    await writeAuditLog({
      action: "USER_DELETE",
      entityType: "USER",
      entityId: deleted.id,
      summary: `Xóa tài khoản nhân viên ${deleted.name} (${deleted.email})`,
    });

    return NextResponse.json({
      message: "Đã xóa tài khoản nhân viên.",
      authSynced: authDelete.synced,
    });
  } catch (error) {
    console.error("Lỗi xóa nhân viên:", error);
    return NextResponse.json(
      { error: "Không thể xóa tài khoản nhân viên." },
      { status: 500 }
    );
  }
}
