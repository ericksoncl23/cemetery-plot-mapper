import { prisma } from "@/lib/prisma";
import { requireWriteStaffApi } from "@/lib/auth";
import { parseJsonBody, updateDeedSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const parsed = await parseJsonBody(request, updateDeedSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data;

    const existing = await prisma.deed.findUnique({ where: { id } });
    if (!existing) {
      return Response.json({ error: "Deed not found." }, { status: 404 });
    }

    const cleanOwner =
      typeof body.ownerName === "string" ? body.ownerName.trim() : undefined;
    if (cleanOwner !== undefined && !cleanOwner) {
      return Response.json(
        { error: "Deed holder name cannot be empty." },
        { status: 400 }
      );
    }

    const cleanDeedNumber =
      typeof body.deedNumber === "string" ? body.deedNumber.trim() : undefined;
    if (cleanDeedNumber !== undefined && !cleanDeedNumber) {
      return Response.json(
        { error: "Deed number cannot be empty." },
        { status: 400 }
      );
    }

    if (cleanDeedNumber && cleanDeedNumber !== existing.deedNumber) {
      const conflict = await prisma.deed.findUnique({
        where: { deedNumber: cleanDeedNumber },
      });
      if (conflict) {
        return Response.json(
          { error: `Deed number "${cleanDeedNumber}" is already in use.` },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.deed.update({
      where: { id },
      data: {
        deedNumber: cleanDeedNumber,
        ownerName: cleanOwner,
        ownerEmail:
          body.ownerEmail !== undefined
            ? body.ownerEmail?.trim() || null
            : undefined,
        ownerPhone:
          body.ownerPhone !== undefined
            ? body.ownerPhone?.trim() || null
            : undefined,
        ownerAddress:
          body.ownerAddress !== undefined
            ? body.ownerAddress?.trim() || null
            : undefined,
        purchaseDate:
          typeof body.purchaseDate === "string" && body.purchaseDate.trim()
            ? body.purchaseDate.trim()
            : undefined,
        purchasePrice:
          typeof body.purchasePrice === "number" &&
          !Number.isNaN(body.purchasePrice)
            ? body.purchasePrice
            : undefined,
        status:
          typeof body.status === "string" && body.status.trim()
            ? body.status.trim()
            : undefined,
        notes:
          body.notes !== undefined ? body.notes?.trim() || null : undefined,
      },
    });

    await logAudit({
      actor: auth.user,
      action: "UPDATE",
      entityType: "DEED",
      entityId: updated.id,
      summary: `Updated deed ${updated.deedNumber} (${updated.ownerName})`,
      before: { deedNumber: existing.deedNumber, ownerName: existing.ownerName, status: existing.status },
      after: { deedNumber: updated.deedNumber, ownerName: updated.ownerName, status: updated.status },
    });

    return Response.json(updated);
  } catch (error) {
    console.error("PATCH /api/deeds/[id] error:", error);
    return Response.json(
      { error: "Failed to update deed" },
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
    const existing = await prisma.deed.findUnique({ where: { id } });
    if (!existing) {
      return Response.json({ error: "Deed not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.deed.delete({ where: { id } });

      const intermentCount = await tx.interment.count({
        where: { plotId: existing.plotId },
      });
      const deedCount = await tx.deed.count({
        where: { plotId: existing.plotId },
      });

      if (intermentCount === 0 && deedCount === 0) {
        await tx.plot.update({
          where: { id: existing.plotId },
          data: { status: "AVAILABLE" },
        });
      }
    });

    await logAudit({
      actor: auth.user,
      action: "DELETE",
      entityType: "DEED",
      entityId: id,
      summary: `Deleted deed ${existing.deedNumber} (${existing.ownerName})`,
      before: { deedNumber: existing.deedNumber, ownerName: existing.ownerName, plotId: existing.plotId },
    });

    return Response.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/deeds/[id] error:", error);
    return Response.json({ error: "Failed to delete deed" }, { status: 500 });
  }
}
