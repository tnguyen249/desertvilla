import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const rooms = await prisma.room.findMany({
      include: { roomType: true },
      orderBy: [{ zone: "asc" }, { roomNumber: "asc" }],
    });

    return NextResponse.json(rooms);
  } catch (error) {
    console.error("Lỗi lấy danh sách phòng:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách phòng." },
      { status: 500 }
    );
  }
}
