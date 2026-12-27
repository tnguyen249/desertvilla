import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPrivilegedApiAccess } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const access = await checkPrivilegedApiAccess();
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get("entityType") ?? "ALL";

    const logs = await prisma.auditLog.findMany({
      where: entityType !== "ALL" ? { entityType } : undefined,
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ logs });
  } catch (error) {
    console.error("Lỗi tải nhật ký thao tác:", error);
    return NextResponse.json(
      { error: "Không thể tải nhật ký thao tác." },
      { status: 500 }
    );
  }
}
