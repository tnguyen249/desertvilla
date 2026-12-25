import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { roomTypeSchema } from "@/lib/validations";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = roomTypeSchema.partial().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu hạng phòng không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await prisma.roomType.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.basePrice !== undefined
          ? { basePrice: parsed.data.basePrice }
          : {}),
        ...(parsed.data.weekendPrice !== undefined
          ? { weekendPrice: parsed.data.weekendPrice ?? null }
          : {}),
        ...(parsed.data.maxGuests !== undefined
          ? { maxGuests: parsed.data.maxGuests }
          : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
      },
      include: { _count: { select: { rooms: true } } },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi cập nhật hạng phòng:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật hạng phòng." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const count = await prisma.room.count({ where: { roomTypeId: id } });
    if (count > 0) {
      return NextResponse.json(
        {
          error: `Không thể xóa hạng phòng này vì còn ${count} phòng đang sử dụng.`,
        },
        { status: 409 }
      );
    }
    await prisma.roomType.delete({ where: { id } });
    return NextResponse.json({ message: "Đã xóa hạng phòng." });
  } catch (error) {
    console.error("Lỗi xóa hạng phòng:", error);
    return NextResponse.json(
      { error: "Không thể xóa hạng phòng." },
      { status: 500 }
    );
  }
}
