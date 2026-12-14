import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/auth";

export async function POST(request: Request) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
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
    } = body;

    if (!plotId || !ownerName?.trim()) {
      return Response.json(
        { error: "plotId and ownerName are required" },
        { status: 400 }
      );
    }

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

    return Response.json(result, { status: 201 });
  } catch (error) {
    console.error("POST /api/deeds error:", error);
    return Response.json(
      { error: "Failed to issue Right of Interment deed" },
      { status: 500 }
    );
  }
}
