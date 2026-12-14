import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/auth";

export async function POST(request: Request) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const {
      cemeteryId,
      name,
      code,
      color = "#10b981",
      description = null,
    } = body;

    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanCode =
      typeof code === "string"
        ? code.trim().toUpperCase().replace(/\s+/g, "-")
        : "";

    if (!cemeteryId || !cleanName || !cleanCode) {
      return Response.json(
        { error: "Section name and short code are required." },
        { status: 400 }
      );
    }

    const existing = await prisma.section.findUnique({
      where: {
        cemeteryId_code: {
          cemeteryId,
          code: cleanCode,
        },
      },
    });

    if (existing) {
      return Response.json(
        {
          error: `Section code "${cleanCode}" already exists. Choose a unique code.`,
        },
        { status: 409 }
      );
    }

    const created = await prisma.section.create({
      data: {
        cemeteryId,
        name: cleanName,
        code: cleanCode,
        color: typeof color === "string" && color.trim() ? color.trim() : "#10b981",
        description:
          typeof description === "string" && description.trim()
            ? description.trim()
            : null,
        boundaryGeoJson: JSON.stringify({
          type: "Polygon",
          coordinates: [[]],
        }),
      },
    });

    return Response.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/sections error:", error);
    return Response.json(
      { error: "Failed to create section" },
      { status: 500 }
    );
  }
}
