import { NextRequest, NextResponse } from "next/server";
import { syncAllRoomsIcal } from "@/services/ota-sync.service";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${secret}`) return true;

  const { searchParams } = new URL(request.url);
  if (searchParams.get("secret") === secret) return true;

  return false;
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json(
      { error: "Không có quyền truy cập cron đồng bộ iCal." },
      { status: 401 }
    );
  }

  try {
    const result = await syncAllRoomsIcal();
    return NextResponse.json(result);
  } catch (error) {
    console.error("Lỗi cron sync iCal:", error);
    return NextResponse.json(
      { error: "Đồng bộ iCal thất bại." },
      { status: 500 }
    );
  }
}
