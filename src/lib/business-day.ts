import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { APP_TIMEZONE } from "@/lib/format";

export const DAILY_CUTOFF_HOUR = 17;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayVnStr(now = new Date()): string {
  return formatInTimeZone(now, APP_TIMEZONE, "yyyy-MM-dd");
}

export function getCurrentVnHour(now = new Date()): number {
  return Number(formatInTimeZone(now, APP_TIMEZONE, "HH"));
}

export function shiftDateStr(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

/**
 * Chu kỳ chốt doanh thu 17:00 hàng ngày của DesertVilla theo múi giờ Asia/Ho_Chi_Minh.
 * - Ngày báo cáo `reportDateStr` (VD: 2026-12-26) bao gồm các giao dịch:
 *   `windowStart` = 17:00:00.000 ngày hôm trước (25/12/2026 17:00)
 *   `windowEnd`   = 17:00:00.000 ngày báo cáo   (26/12/2026 17:00)
 * - Dùng nửa khoảng [windowStart, windowEnd) (`gte: windowStart, lt: windowEnd`)
 *   để mọi giao dịch đúng 17:00:00 thuộc duy nhất 1 kỳ báo cáo, không trùng & không sót.
 */
export function getDaily17hCutoffWindow(rawDateStr?: string | null) {
  const todayStr = getTodayVnStr();
  const reportDateStr =
    rawDateStr && DATE_REGEX.test(rawDateStr) ? rawDateStr : todayStr;
  const prevDateStr = shiftDateStr(reportDateStr, -1);

  const hh = String(DAILY_CUTOFF_HOUR).padStart(2, "0");
  const windowStart = fromZonedTime(`${prevDateStr}T${hh}:00:00`, APP_TIMEZONE);
  const windowEnd = fromZonedTime(`${reportDateStr}T${hh}:00:00`, APP_TIMEZONE);

  return {
    todayStr,
    reportDateStr,
    prevDateStr,
    cutoffHour: DAILY_CUTOFF_HOUR,
    windowStart,
    windowEnd,
    windowStartLabel: formatInTimeZone(
      windowStart,
      APP_TIMEZONE,
      "dd/MM/yyyy HH:mm"
    ),
    windowEndLabel: formatInTimeZone(
      windowEnd,
      APP_TIMEZONE,
      "dd/MM/yyyy HH:mm"
    ),
  };
}

/**
 * Định dạng Date sang chuỗi `YYYY-MM-DDTHH:mm` theo múi giờ Việt Nam cho input `datetime-local`.
 */
export function toVnDateTimeLocalValue(date: Date): string {
  return formatInTimeZone(date, APP_TIMEZONE, "yyyy-MM-dd'T'HH:mm");
}

/**
 * Trả về mốc bắt đầu chu kỳ 17:00 gần nhất theo giờ Việt Nam (`YYYY-MM-DDTHH:mm`)
 * để làm mặc định chính xác cho biểu mẫu Chốt ca / Chốt báo cáo 17:00.
 */
export function getDefaultCutoffStartLocalValue(now = new Date()): string {
  const todayStr = getTodayVnStr(now);
  const currentHour = getCurrentVnHour(now);
  // Trước 18:00 (bao gồm khung giờ chốt 17:00–17:59) -> mốc bắt đầu là 17:00 hôm qua.
  // Từ 18:00 trở đi -> đã sang chu kỳ mới bắt đầu từ 17:00 hôm nay.
  const startDateStr =
    currentHour >= DAILY_CUTOFF_HOUR + 1
      ? todayStr
      : shiftDateStr(todayStr, -1);
  return `${startDateStr}T${String(DAILY_CUTOFF_HOUR).padStart(2, "0")}:00`;
}

/**
 * Chuyển chuỗi từ input `datetime-local` (`YYYY-MM-DDTHH:mm`) hoặc ISO có timezone sang Date UTC chuẩn.
 */
export function parseVnDateTimeInput(raw: string): Date {
  const trimmed = raw.trim();
  // Nếu đã có hậu tố timezone (Z hoặc +07:00 / -05:00) -> parse trực tiếp
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    return new Date(trimmed);
  }
  // Chuỗi datetime-local không có timezone -> hiểu theo múi giờ Asia/Ho_Chi_Minh
  const normalized = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  return fromZonedTime(normalized, APP_TIMEZONE);
}
