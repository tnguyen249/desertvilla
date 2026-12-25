import { formatInTimeZone } from "date-fns-tz";

export const APP_TIMEZONE = "Asia/Ho_Chi_Minh";

const currencyFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

/**
 * Định dạng tiền tệ VNĐ theo chuẩn DesertVilla: "650.000 ₫"
 */
export function formatCurrency(amount: number | bigint): string {
  const numericValue = typeof amount === "bigint" ? Number(amount) : amount;
  return currencyFormatter.format(numericValue).replace(/\u00a0/g, " ");
}

/**
 * Định dạng ngày theo chuẩn dd/mm/yyyy ở múi giờ Asia/Ho_Chi_Minh
 */
export function formatDate(date: Date | string | number): string {
  return formatInTimeZone(new Date(date), APP_TIMEZONE, "dd/MM/yyyy");
}

/**
 * Định dạng ngày giờ theo chuẩn dd/mm/yyyy HH:mm (24h) ở múi giờ Asia/Ho_Chi_Minh
 */
export function formatDateTime(date: Date | string | number): string {
  return formatInTimeZone(new Date(date), APP_TIMEZONE, "dd/MM/yyyy HH:mm");
}
