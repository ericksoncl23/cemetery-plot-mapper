import { prisma } from "@/lib/prisma";
import { requireWriteStaffApi } from "@/lib/auth";
import { createSectionSchema, parseJsonBody } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(request, createSectionSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const { cemeteryId, name, code, color, description = null } = parsed.data;

    const cleanName = name.trim();
    const cleanCode = code.trim().toUpperCase().replace(/\s+/g, "-");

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

    await logAudit({
      actor: auth.user,
      action: "CREATE",
      entityType: "SECTION",
      entityId: created.id,
      summary: `Created section "${created.name}" (${created.code})`,
      after: { name: created.name, code: created.code, color: created.color },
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
