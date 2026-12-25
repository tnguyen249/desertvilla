import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;

/**
 * Băm mật khẩu an toàn bằng scrypt kèm salt ngẫu nhiên.
 * Định dạng lưu trữ: `scrypt:<salt_hex>:<hash_hex>`
 */
export function hashPassword(plainPassword: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(plainPassword, salt, KEY_LENGTH).toString("hex");
  return `scrypt:${salt}:${derivedKey}`;
}

/**
 * Đối chiếu mật khẩu thường với chuỗi băm `scrypt:<salt>:<hash>` theo thời gian hằng số.
 */
export function verifyPassword(
  plainPassword: string,
  storedHash: string | null | undefined
): boolean {
  if (!storedHash || !storedHash.startsWith("scrypt:")) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3) return false;

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = scryptSync(plainPassword, salt, KEY_LENGTH);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
