import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/password";

const createUserSchema = z.object({
  email: z.string().trim().email("Địa chỉ email không hợp lệ."),
  name: z.string().trim().min(1, "Vui lòng nhập họ tên nhân viên."),
  password: z
    .string()
    .min(6, "Mật khẩu đăng nhập tối thiểu 6 ký tự.")
    .max(128, "Mật khẩu quá dài."),
  role: z.enum(["ADMIN", "MANAGER", "RECEPTIONIST"]).default("RECEPTIONIST"),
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

export async function GET() {
  try {
    const users = await prisma.user.findMany({
      select: USER_PUBLIC_SELECT,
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

    const email = parsed.data.email.toLowerCase();
    const passwordHash = hashPassword(parsed.data.password);

    // Kiểm tra trùng email trước khi tạo trên Supabase Auth
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Email nhân viên này đã tồn tại trong hệ thống." },
        { status: 409 }
      );
    }

    // Nếu đã cấu hình Supabase Service Role Key, tạo luôn tài khoản đăng nhập trên Supabase Auth
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    let authSynced = false;

    if (supabaseUrl && serviceRoleKey) {
      const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { error: authError } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: parsed.data.password,
        email_confirm: true,
        app_metadata: { role: parsed.data.role },
        user_metadata: { full_name: parsed.data.name },
      });

      if (authError) {
        return NextResponse.json(
          {
            error: `Không thể tạo tài khoản đăng nhập trên Supabase Auth: ${authError.message}`,
          },
          { status: 400 }
        );
      }
      authSynced = true;
    }

    const created = await prisma.user.create({
      data: {
        email,
        name: parsed.data.name,
        passwordHash,
        role: parsed.data.role,
      },
      select: USER_PUBLIC_SELECT,
    });

    await writeAuditLog({
      action: "USER_CREATE",
      entityType: "USER",
      entityId: created.id,
      summary: `Thêm tài khoản nhân viên ${created.name} (${created.email}) — vai trò ${created.role}`,
    });

    return NextResponse.json({ ...created, authSynced }, { status: 201 });
  } catch (error) {
    console.error("Lỗi tạo tài khoản nhân viên:", error);
    return NextResponse.json(
      { error: "Không thể thêm nhân viên (có thể email đã tồn tại)." },
      { status: 500 }
    );
  }
}
