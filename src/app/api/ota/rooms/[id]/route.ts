import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { validateSafeIcalUrl } from "@/lib/url-safety";

const updateIcalUrlSchema = z.object({
  icalImportUrl: z
    .string()
    .trim()
    .nullable()
    .or(z.literal("")),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = updateIcalUrlSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const rawUrl = parsed.data.icalImportUrl ?? "";
    if (rawUrl !== "") {
      const check = validateSafeIcalUrl(rawUrl);
      if (!check.ok) {
        return NextResponse.json(
          { error: check.message ?? "Liên kết iCal không an toàn." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.room.update({
      where: { id },
      data: {
        icalImportUrl: rawUrl !== "" ? rawUrl : null,
      },
      include: { roomType: true },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Lỗi lưu icalImportUrl:", error);
    return NextResponse.json(
      { error: "Không thể lưu liên kết iCal cho phòng." },
      { status: 500 }
    );
  }
}
