/**
 * Kiểm tra an toàn SSRF cho các đường dẫn iCal nhập từ OTA.
 * - Bắt buộc giao thức https://
 * - Không cho phép username/password nhúng trong URL
 * - Chặn localhost, tên miền nội bộ (*.local, *.internal), địa chỉ IP loopback/private/link-local/metadata
 */
export function validateSafeIcalUrl(rawUrl: string): {
  ok: boolean;
  message?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      message: "Đường dẫn iCal không đúng định dạng URL.",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      message: "Đường dẫn iCal bắt buộc phải sử dụng giao thức bảo mật https://.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      message: "Đường dẫn iCal không được chứa thông tin đăng nhập (user:pass@).",
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (
    !hostname ||
    hostname === "localhost" ||
    hostname === "0.0.0.0" ||
    hostname === "::" ||
    hostname === "::1" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".home.arpa")
  ) {
    return {
      ok: false,
      message: "Không được phép dùng địa chỉ nội bộ hoặc localhost cho liên kết iCal.",
    };
  }

  // Kiểm tra địa chỉ IPv4 private / loopback / link-local / metadata
  const ipv4Match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b, c, d] = ipv4Match.slice(1).map(Number);
    if (a > 255 || b > 255 || c > 255 || d > 255) {
      return { ok: false, message: "Địa chỉ IP trong liên kết iCal không hợp lệ." };
    }
    const isPrivate =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224;
    if (isPrivate) {
      return {
        ok: false,
        message: "Không được phép dùng địa chỉ IP nội bộ hoặc riêng tư cho liên kết iCal.",
      };
    }
  }

  // Chặn IPv6 private/link-local/mapped IPv4
  if (hostname.includes(":")) {
    if (
      hostname.startsWith("fc") ||
      hostname.startsWith("fd") ||
      hostname.startsWith("fe80") ||
      hostname.startsWith("::ffff:")
    ) {
      return {
        ok: false,
        message: "Không được phép dùng địa chỉ IPv6 nội bộ cho liên kết iCal.",
      };
    }
  }

  return { ok: true };
}
