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

    const cleanFirst =
      typeof body.firstName === "string" ? body.firstName.trim() : undefined;
    const cleanLast =
      typeof body.lastName === "string" ? body.lastName.trim() : undefined;

    if (
      (cleanFirst !== undefined && !cleanFirst) ||
      (cleanLast !== undefined && !cleanLast)
    ) {
      return Response.json(
        { error: "First name and last name are required." },
        { status: 400 }
      );
    }

    const updated = await prisma.interment.update({
      where: { id },
      data: {
        firstName: cleanFirst,
        middleName:
          body.middleName !== undefined ? body.middleName?.trim() || null : undefined,
        lastName: cleanLast,
        maidenName:
          body.maidenName !== undefined ? body.maidenName?.trim() || null : undefined,
        suffix:
          body.suffix !== undefined ? body.suffix?.trim() || null : undefined,
        birthDate: body.birthDate !== undefined ? body.birthDate || null : undefined,
        deathDate: body.deathDate !== undefined ? body.deathDate || null : undefined,
        burialDate: body.burialDate !== undefined ? body.burialDate || null : undefined,
        intermentType: body.intermentType,
        isVeteran:
          typeof body.isVeteran === "boolean" ? body.isVeteran : undefined,
        veteranBranch:
          body.veteranBranch !== undefined
            ? body.veteranBranch?.trim() || null
            : undefined,
        epitaph:
          body.epitaph !== undefined ? body.epitaph?.trim() || null : undefined,
        obituary:
          body.obituary !== undefined ? body.obituary?.trim() || null : undefined,
        funeralHome:
          body.funeralHome !== undefined
            ? body.funeralHome?.trim() || null
            : undefined,
        isPublic:
          typeof body.isPublic === "boolean" ? body.isPublic : undefined,
      },
    });

    return Response.json(updated);
  } catch (error) {
    console.error("PATCH /api/interments/[id] error:", error);
    return Response.json(
      { error: "Failed to update interment" },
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
    const existing = await prisma.interment.findUnique({ where: { id } });
    if (!existing) {
      return Response.json({ error: "Interment not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.interment.delete({ where: { id } });

      const remainingInterments = await tx.interment.count({
        where: { plotId: existing.plotId },
      });

      if (remainingInterments === 0) {
        const activeDeeds = await tx.deed.count({
          where: { plotId: existing.plotId, status: "ACTIVE" },
        });
        await tx.plot.update({
          where: { id: existing.plotId },
          data: { status: activeDeeds > 0 ? "RESERVED" : "AVAILABLE" },
        });
      }
    });

    return Response.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/interments/[id] error:", error);
    return Response.json(
      { error: "Failed to delete interment" },
      { status: 500 }
    );
  }
}
