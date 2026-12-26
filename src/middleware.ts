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
const PRIVILEGED_PAGE_PREFIXES = [
  "/reports",
  "/settings/ota",
  "/settings/rooms",
  "/settings/users",
];
const PRIVILEGED_API_PREFIXES = [
  "/api/reports",
  "/api/exports/room-revenue",
  "/api/ota/rooms",
  "/api/ota/feeds",
  "/api/ota/sync",
  "/api/room-types",
  "/api/users",
  "/api/audit-logs",
];

// Các route yêu cầu đăng nhập (ADMIN, MANAGER, RECEPTIONIST)
const PROTECTED_PAGE_PREFIXES = [
  "/calendar",
  "/front-desk",
  "/housekeeping",
  "/cashbook",
  "/reports",
  "/settings/ota",
  "/settings/rooms",
  "/settings/users",
];

function startsWithAny(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function sanitizeNextPath(raw: string | null): string {
  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.startsWith("/login")
  ) {
    return "/calendar";
  }
  return raw;
}

function normalizeRole(raw: unknown): string {
  if (typeof raw !== "string") return "RECEPTIONIST";
  const upper = raw.trim().toUpperCase();
  if (upper === "ADMIN" || upper === "MANAGER" || upper === "RECEPTIONIST") {
    return upper;
  }
  return "RECEPTIONIST";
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
      targetUrl.pathname = sanitizeNextPath(
        request.nextUrl.searchParams.get("next")
      );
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

  // CHỈ tin cậy app_metadata.role (do server/admin quản lý). Tuyệt đối không đọc user_metadata.role.
  const role = normalizeRole(user.app_metadata?.role);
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
    "/front-desk/:path*",
    "/housekeeping/:path*",
    "/cashbook/:path*",
    "/reports/:path*",
    "/settings/:path*",
    "/api/:path*",
  ],
};
