import { prisma } from "@/lib/prisma";
import { requireWriteStaffApi } from "@/lib/auth";
import { createDeedSchema, parseJsonBody } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(request, createDeedSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const {
      plotId,
      deedNumber,
      ownerName,
      ownerEmail = null,
      ownerPhone = null,
      ownerAddress = null,
      purchaseDate,
      purchasePrice,
      notes = null,
    } = parsed.data;

    const generatedDeedNo =
      deedNumber?.trim() ||
      `ROI-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const result = await prisma.$transaction(async (tx) => {
      const plot = await tx.plot.findUnique({ where: { id: plotId } });
      if (!plot) {
        throw new Error("Plot not found");
      }

      const deed = await tx.deed.create({
        data: {
          plotId,
          deedNumber: generatedDeedNo,
          ownerName: ownerName.trim(),
          ownerEmail: ownerEmail?.trim() || null,
          ownerPhone: ownerPhone?.trim() || null,
          ownerAddress: ownerAddress?.trim() || null,
          purchaseDate: purchaseDate || new Date().toISOString().slice(0, 10),
          purchasePrice:
            typeof purchasePrice === "number" ? purchasePrice : plot.price,
          status: "ACTIVE",
          notes: notes?.trim() || null,
        },
      });

      if (plot.status === "AVAILABLE") {
        await tx.plot.update({
          where: { id: plotId },
          data: { status: "RESERVED" },
        });
      }

      return deed;
    });

    await logAudit({
      actor: auth.user,
      action: "CREATE",
      entityType: "DEED",
      entityId: result.id,
      summary: `Issued deed ${result.deedNumber} to ${result.ownerName}`,
      after: {
        plotId: result.plotId,
        deedNumber: result.deedNumber,
        ownerName: result.ownerName,
        purchasePrice: result.purchasePrice,
      },
    });

    return Response.json(result, { status: 201 });
  } catch (error) {
    console.error("POST /api/deeds error:", error);
    return Response.json(
      { error: "Failed to issue Right of Interment deed" },
      { status: 500 }
    );
  }
}
