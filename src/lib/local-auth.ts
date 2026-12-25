import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const LOCAL_SESSION_COOKIE = "dv_local_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 ngày

interface LocalSessionPayload {
  email: string;
  exp: number;
}

function getSecret(): string {
  return (
    process.env.LOCAL_AUTH_SECRET ||
    process.env.CRON_SECRET ||
    "desertvilla-local-dev-secret"
  );
}

function sign(data: string): string {
  return createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function createLocalSessionToken(email: string): string {
  const payload: LocalSessionPayload = {
    email: email.toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

export function verifyLocalSessionToken(
  token: string | undefined
): LocalSessionPayload | null {
  if (!token) return null;
  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0) return null;

  const encoded = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = sign(encoded);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as LocalSessionPayload;
    if (
      !payload?.email ||
      typeof payload.exp !== "number" ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function getLocalSessionEmail(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
  const payload = verifyLocalSessionToken(token);
  return payload?.email ?? null;
}

export const LOCAL_SESSION_MAX_AGE = SESSION_TTL_SECONDS;
