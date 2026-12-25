import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { LOCAL_SESSION_COOKIE } from "@/lib/local-auth";

export async function POST() {
  try {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    const response = NextResponse.json({ message: "Đã đăng xuất thành công." });
    response.cookies.set({
      name: LOCAL_SESSION_COOKIE,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error("Lỗi khi đăng xuất:", error);
    return NextResponse.json(
      { error: "Không thể đăng xuất lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
