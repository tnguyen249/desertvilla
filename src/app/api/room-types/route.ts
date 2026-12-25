import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { roomTypeSchema } from "@/lib/validations";

export async function GET() {
  try {
    const roomTypes = await prisma.roomType.findMany({
      include: { _count: { select: { rooms: true } } },
      orderBy: { basePrice: "asc" },
    });
    return NextResponse.json(roomTypes);
  } catch (error) {
    console.error("Lỗi tải danh sách hạng phòng:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách hạng phòng." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = roomTypeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu hạng phòng không hợp lệ." },
        { status: 400 }
      );
    }

    const created = await prisma.roomType.create({
      data: {
        name: parsed.data.name,
        basePrice: parsed.data.basePrice,
        weekendPrice: parsed.data.weekendPrice ?? null,
        maxGuests: parsed.data.maxGuests,
        description: parsed.data.description || null,
      },
      include: { _count: { select: { rooms: true } } },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Lỗi tạo hạng phòng:", error);
    return NextResponse.json(
      { error: "Không thể tạo hạng phòng (có thể tên hạng phòng đã tồn tại)." },
      { status: 500 }
    );
  }
}
