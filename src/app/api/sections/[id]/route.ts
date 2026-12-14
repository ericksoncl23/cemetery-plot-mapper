import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/auth";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const body = await request.json();

    const existing = await prisma.section.findUnique({ where: { id } });
    if (!existing) {
      return Response.json({ error: "Section not found." }, { status: 404 });
    }

    const cleanName =
      typeof body.name === "string" ? body.name.trim() : undefined;
    if (cleanName !== undefined && !cleanName) {
      return Response.json(
        { error: "Section name cannot be empty." },
        { status: 400 }
      );
    }

    const cleanCode =
      typeof body.code === "string"
        ? body.code.trim().toUpperCase().replace(/\s+/g, "-")
        : undefined;
    if (cleanCode !== undefined && !cleanCode) {
      return Response.json(
        { error: "Section code cannot be empty." },
        { status: 400 }
      );
    }

    if (cleanCode && cleanCode !== existing.code) {
      const conflict = await prisma.section.findUnique({
        where: {
          cemeteryId_code: {
            cemeteryId: existing.cemeteryId,
            code: cleanCode,
          },
        },
      });
      if (conflict) {
        return Response.json(
          {
            error: `Section code "${cleanCode}" is already used by another section.`,
          },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.section.update({
      where: { id },
      data: {
        name: cleanName,
        code: cleanCode,
        color: body.color,
        description:
          body.description !== undefined
            ? body.description?.trim() || null
            : undefined,
      },
    });

    return Response.json(updated);
  } catch (error) {
    console.error("PATCH /api/sections/[id] error:", error);
    return Response.json(
      { error: "Failed to update section" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    await prisma.section.delete({ where: { id } });
    return Response.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/sections/[id] error:", error);
    return Response.json(
      { error: "Failed to delete section" },
      { status: 500 }
    );
  }
}
