import { NextResponse } from "next/server";
import { getCurrentUserProfile } from "@/lib/auth";

export async function GET() {
  try {
    const profile = await getCurrentUserProfile();
    if (!profile) {
      return NextResponse.json({ authenticated: false, user: null });
    }
    return NextResponse.json({
      authenticated: true,
      user: profile,
    });
  } catch (error) {
    console.error("Lỗi kiểm tra phiên đăng nhập:", error);
    return NextResponse.json({ authenticated: false, user: null });
  }
}
