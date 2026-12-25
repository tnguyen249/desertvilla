import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const updateRoomStatusSchema = z.object({
  housekeepingStatus: z.enum([
    "CLEAN",
    "DIRTY",
    "INSPECTING",
    "MAINTENANCE",
  ]),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = updateRoomStatusSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Trạng thái buồng phòng không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = await prisma.room.update({
      where: { id },
      data: { housekeepingStatus: parsed.data.housekeepingStatus },
      include: { roomType: true },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi cập nhật trạng thái phòng:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật trạng thái buồng phòng." },
      { status: 500 }
    );
  }
}
