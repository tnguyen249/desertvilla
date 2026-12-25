import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

const updateUserSchema = z.object({
  name: z.string().trim().min(1).optional(),
  role: z.enum(["ADMIN", "MANAGER", "RECEPTIONIST"]).optional(),
  isActive: z.boolean().optional(),
});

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

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
      },
      select: USER_PUBLIC_SELECT,
    });

    await writeAuditLog({
      action: "USER_UPDATE",
      entityType: "USER",
      entityId: updated.id,
      summary: `Cập nhật nhân viên ${updated.email} (vai trò: ${updated.role}, trạng thái: ${updated.isActive ? "Hoạt động" : "Tạm khóa"})`,
    });

    return NextResponse.json(updated);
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
    const deleted = await prisma.user.delete({ where: { id } });

    await writeAuditLog({
      action: "USER_DELETE",
      entityType: "USER",
      entityId: deleted.id,
      summary: `Xóa tài khoản nhân viên ${deleted.name} (${deleted.email})`,
    });

    return NextResponse.json({ message: "Đã xóa tài khoản nhân viên." });
  } catch (error) {
    console.error("Lỗi xóa nhân viên:", error);
    return NextResponse.json(
      { error: "Không thể xóa tài khoản nhân viên." },
      { status: 500 }
    );
  }
}
