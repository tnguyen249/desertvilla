import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Các route công khai có cơ chế xác thực riêng (token / CRON_SECRET / x-api-key) hoặc kiểm tra phiên
const PUBLIC_API_PREFIXES = [
  "/api/auth/",
  "/api/ical/export/",
  "/api/cron/sync-ical",
  "/api/webhooks/booking-email",
];

// Các route chỉ dành cho ADMIN và MANAGER
const PRIVILEGED_PAGE_PREFIXES = ["/reports", "/settings/ota"];
const PRIVILEGED_API_PREFIXES = [
  "/api/reports",
  "/api/ota/rooms",
  "/api/ota/sync",
];

// Các route yêu cầu đăng nhập (ADMIN, MANAGER, RECEPTIONIST)
const PROTECTED_PAGE_PREFIXES = [
  "/calendar",
  "/housekeeping",
  "/reports",
  "/settings/ota",
];

function startsWithAny(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/login")) {
    return "/calendar";
  }
  return raw;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Chưa cấu hình Supabase Auth trong môi trường dev -> bỏ qua chặn middleware
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next();
  }

  const isLoginPage = pathname === "/login";
  const isProtectedPage = startsWithAny(pathname, PROTECTED_PAGE_PREFIXES);
  const isPrivilegedPage = startsWithAny(pathname, PRIVILEGED_PAGE_PREFIXES);
  const isPrivilegedApi = startsWithAny(pathname, PRIVILEGED_API_PREFIXES);
  const isProtectedApi =
    pathname.startsWith("/api/") &&
    !PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isLoginPage && !isProtectedPage && !isProtectedApi) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Nếu đã đăng nhập mà mở trang /login -> chuyển thẳng vào Lịch phòng (hoặc trang đích hợp lệ)
  if (isLoginPage) {
    if (user) {
      const targetUrl = request.nextUrl.clone();
      targetUrl.pathname = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
      targetUrl.search = "";
      return NextResponse.redirect(targetUrl);
    }
    return response;
  }

  if (!user) {
    if (isProtectedApi) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để thực hiện thao tác này." },
        { status: 401 }
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const rawRole =
    (user.app_metadata?.role as string | undefined) ??
    (user.user_metadata?.role as string | undefined) ??
    "RECEPTIONIST";
  const role = rawRole.trim().toUpperCase();

  const isPrivilegedUser = role === "ADMIN" || role === "MANAGER";

  if ((isPrivilegedPage || isPrivilegedApi) && !isPrivilegedUser) {
    if (isPrivilegedApi) {
      return NextResponse.json(
        {
          error:
            "Bạn không có quyền truy cập chức năng này (chỉ dành cho Quản lý / Quản trị viên).",
        },
        { status: 403 }
      );
    }
    const calendarUrl = request.nextUrl.clone();
    calendarUrl.pathname = "/calendar";
    calendarUrl.searchParams.set("denied", "1");
    return NextResponse.redirect(calendarUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/login",
    "/calendar/:path*",
    "/housekeeping/:path*",
    "/reports/:path*",
    "/settings/:path*",
    "/api/:path*",
  ],
};
