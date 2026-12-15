import { prisma } from "@/lib/prisma";
import { requireWriteStaffApi } from "@/lib/auth";
import { parseJsonBody, updateSectionSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const parsed = await parseJsonBody(request, updateSectionSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data;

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

    await logAudit({
      actor: auth.user,
      action: "UPDATE",
      entityType: "SECTION",
      entityId: updated.id,
      summary: `Updated section "${updated.name}" (${updated.code})`,
      before: { name: existing.name, code: existing.code, color: existing.color },
      after: { name: updated.name, code: updated.code, color: updated.color },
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
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const existing = await prisma.section.findUnique({ where: { id } });
    await prisma.section.delete({ where: { id } });
    if (existing) {
      await logAudit({
        actor: auth.user,
        action: "DELETE",
        entityType: "SECTION",
        entityId: id,
        summary: `Deleted section "${existing.name}" (${existing.code})`,
        before: { name: existing.name, code: existing.code },
      });
    }
    return Response.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/sections/[id] error:", error);
    return Response.json(
      { error: "Failed to delete section" },
      { status: 500 }
    );
  }
}
