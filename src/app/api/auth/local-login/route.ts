import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isAuthConfigured } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import {
  createLocalSessionToken,
  LOCAL_SESSION_COOKIE,
  LOCAL_SESSION_MAX_AGE,
} from "@/lib/local-auth";

const localLoginSchema = z.object({
  email: z.string().trim().email("Địa chỉ email không hợp lệ."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

export async function POST(request: NextRequest) {
  try {
    if (isAuthConfigured()) {
      return NextResponse.json(
        { error: "Hệ thống đang dùng Supabase Auth, không dùng đăng nhập cục bộ." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = localLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        passwordHash: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại." },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Tài khoản này đã bị tạm khóa. Vui lòng liên hệ quản trị viên." },
        { status: 403 }
      );
    }

    if (!verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại." },
        { status: 401 }
      );
    }

    const token = createLocalSessionToken(user.email);
    const response = NextResponse.json({
      authenticated: true,
      user: {
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });

    response.cookies.set({
      name: LOCAL_SESSION_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: LOCAL_SESSION_MAX_AGE,
    });

    return response;
  } catch (error) {
    console.error("Lỗi đăng nhập cục bộ:", error);
    return NextResponse.json(
      { error: "Không thể đăng nhập lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
