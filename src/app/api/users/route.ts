import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

const createUserSchema = z.object({
  email: z.string().trim().email("Địa chỉ email không hợp lệ."),
  name: z.string().trim().min(1, "Vui lòng nhập họ tên nhân viên."),
  role: z.enum(["ADMIN", "MANAGER", "RECEPTIONIST"]).default("RECEPTIONIST"),
});

export async function GET() {
  try {
    const users = await prisma.user.findMany({
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
    });
    return NextResponse.json(users);
  } catch (error) {
    console.error("Lỗi tải danh sách nhân viên:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách nhân viên." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const created = await prisma.user.create({
      data: {
        email: parsed.data.email.toLowerCase(),
        name: parsed.data.name,
        role: parsed.data.role,
      },
    });

    await writeAuditLog({
      action: "USER_CREATE",
      entityType: "USER",
      entityId: created.id,
      summary: `Thêm tài khoản nhân viên ${created.name} (${created.email}) — vai trò ${created.role}`,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Lỗi tạo tài khoản nhân viên:", error);
    return NextResponse.json(
      { error: "Không thể thêm nhân viên (có thể email đã tồn tại)." },
      { status: 500 }
    );
  }
}
