import { prisma } from "@/lib/prisma";
import { requireWriteStaffApi } from "@/lib/auth";
import { createIntermentSchema, parseJsonBody } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(request, createIntermentSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const {
      plotId,
      firstName,
      middleName = null,
      lastName,
      maidenName = null,
      suffix = null,
      birthDate = null,
      deathDate = null,
      burialDate = null,
      intermentType,
      isVeteran,
      veteranBranch = null,
      epitaph = null,
      obituary = null,
      funeralHome = null,
      isPublic,
    } = parsed.data;

    const plot = await prisma.plot.findUnique({
      where: { id: plotId },
      include: { interments: true },
    });

    if (!plot) {
      return Response.json({ error: "Plot not found" }, { status: 404 });
    }

    if (plot.interments.length >= plot.capacity) {
      return Response.json(
        {
          error: `Plot ${plot.plotNumber} has reached its maximum capacity of ${plot.capacity} interments.`,
        },
        { status: 400 }
      );
    }

    // Standard single-grave rule: full casket allowed on 1st interment only; additional spaces are cremation/urn
    if (intermentType === "FULL_BURIAL" && plot.interments.length > 0) {
      return Response.json(
        {
          error:
            "A full casket burial is permitted on the 1st interment only. Select Cremation or Urn Inurnment for additional interments.",
        },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const interment = await tx.interment.create({
        data: {
          plotId,
          firstName: firstName.trim(),
          middleName: middleName?.trim() || null,
          lastName: lastName.trim(),
          maidenName: maidenName?.trim() || null,
          suffix: suffix?.trim() || null,
          birthDate: birthDate || null,
          deathDate: deathDate || null,
          burialDate: burialDate || null,
          intermentType,
          isVeteran: Boolean(isVeteran),
          veteranBranch: veteranBranch?.trim() || null,
          epitaph: epitaph?.trim() || null,
          obituary: obituary?.trim() || null,
          funeralHome: funeralHome?.trim() || null,
          isPublic: Boolean(isPublic),
        },
      });

      await tx.plot.update({
        where: { id: plotId },
        data: { status: "OCCUPIED" },
      });

      return interment;
    });

    await logAudit({
      actor: auth.user,
      action: "CREATE",
      entityType: "INTERMENT",
      entityId: result.id,
      summary: `Added interment ${result.firstName} ${result.lastName} to plot ${plot.plotNumber}`,
      after: {
        plotId: result.plotId,
        firstName: result.firstName,
        lastName: result.lastName,
        intermentType: result.intermentType,
      },
    });

    return Response.json(result, { status: 201 });
  } catch (error) {
    console.error("POST /api/interments error:", error);
    return Response.json(
      { error: "Failed to create interment record" },
      { status: 500 }
    );
  }
}
