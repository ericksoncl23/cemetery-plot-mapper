import { prisma } from "@/lib/prisma";
import {
  computeSectionBoundaryFromPlots,
  createPlotPolygon,
  findOverlappingPlot,
  findOverlappingSection,
  GeoJsonPolygon,
} from "@/lib/geo";
import { requireStaffApi } from "@/lib/auth";
import { deleteLocalPlotPhoto } from "@/lib/uploads";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const body = await request.json();

    const existing = await prisma.plot.findUnique({ where: { id } });
    if (!existing) {
      return Response.json({ error: "Plot not found" }, { status: 404 });
    }

    const nextLat = typeof body.lat === "number" ? body.lat : existing.lat;
    const nextLng = typeof body.lng === "number" ? body.lng : existing.lng;
    const nextWidth =
      typeof body.widthFt === "number" ? body.widthFt : existing.widthFt;
    const nextLength =
      typeof body.lengthFt === "number" ? body.lengthFt : existing.lengthFt;
    const nextRotation =
      typeof body.rotationDeg === "number"
        ? body.rotationDeg
        : existing.rotationDeg;

    const geometryChanged =
      nextLat !== existing.lat ||
      nextLng !== existing.lng ||
      nextWidth !== existing.widthFt ||
      nextLength !== existing.lengthFt ||
      nextRotation !== existing.rotationDeg;

    const geometryGeoJson = body.geometryGeoJson
      ? typeof body.geometryGeoJson === "string"
        ? body.geometryGeoJson
        : JSON.stringify(body.geometryGeoJson)
      : geometryChanged
        ? JSON.stringify(
            createPlotPolygon(nextLng, nextLat, nextWidth, nextLength, nextRotation)
          )
        : existing.geometryGeoJson;

    let nextSectionBoundaryJson: string | null = null;
    if (geometryChanged) {
      const [currentSection, cemeteryPlots, otherSections] = await Promise.all([
        prisma.section.findUnique({
          where: { id: existing.sectionId },
          select: { id: true, name: true, code: true },
        }),
        prisma.plot.findMany({
          where: { cemeteryId: existing.cemeteryId },
          select: {
            id: true,
            sectionId: true,
            plotNumber: true,
            lng: true,
            lat: true,
            widthFt: true,
            lengthFt: true,
            rotationDeg: true,
            geometryGeoJson: true,
          },
        }),
        prisma.section.findMany({
          where: {
            cemeteryId: existing.cemeteryId,
            id: { not: existing.sectionId },
          },
          select: { id: true, name: true, code: true, boundaryGeoJson: true },
        }),
      ]);

      // Prevent overlapping any other plot in the cemetery
      const nextPoly = JSON.parse(geometryGeoJson) as GeoJsonPolygon;
      const overlappingPlot = findOverlappingPlot(
        nextPoly,
        cemeteryPlots.filter((p) => p.id !== id),
        { lng: nextLng, lat: nextLat }
      );
      if (overlappingPlot) {
        return Response.json(
          {
            error: `Cannot place plot here because it overlaps Plot ${overlappingPlot.plotNumber}.`,
          },
          { status: 409 }
        );
      }

      const sectionPlots = cemeteryPlots.filter(
        (p) => p.sectionId === existing.sectionId
      );
      const projectedPlots = sectionPlots.map((p) =>
        p.id === id
          ? {
              lng: nextLng,
              lat: nextLat,
              widthFt: nextWidth,
              lengthFt: nextLength,
              rotationDeg: nextRotation,
              geometryGeoJson,
            }
          : p
      );

      const projectedBoundary = computeSectionBoundaryFromPlots(projectedPlots);
      const conflict = findOverlappingSection(projectedBoundary, otherSections);
      if (conflict) {
        const secLabel = currentSection
          ? `"${currentSection.name}" (${currentSection.code})`
          : "this section";
        return Response.json(
          {
            error: `Moving or resizing this plot would cause ${secLabel} to overlap section "${conflict.name}" (${conflict.code}).`,
          },
          { status: 409 }
        );
      }

      nextSectionBoundaryJson = JSON.stringify(projectedBoundary);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const plotRec = await tx.plot.update({
        where: { id },
        data: {
          plotNumber: body.plotNumber ?? existing.plotNumber,
          rowLabel: body.rowLabel ?? existing.rowLabel,
          lotNumber:
            body.lotNumber !== undefined
              ? body.lotNumber || null
              : existing.lotNumber,
          graveNumber: body.graveNumber ?? existing.graveNumber,
          plotType: body.plotType ?? existing.plotType,
          status: body.status ?? existing.status,
          capacity:
            typeof body.capacity === "number"
              ? body.capacity
              : existing.capacity,
          price: typeof body.price === "number" ? body.price : existing.price,
          widthFt: nextWidth,
          lengthFt: nextLength,
          rotationDeg: nextRotation,
          lat: nextLat,
          lng: nextLng,
          geometryGeoJson,
          monumentType:
            body.monumentType !== undefined
              ? body.monumentType || null
              : existing.monumentType,
          headstonePhotoUrl:
            body.headstonePhotoUrl !== undefined
              ? body.headstonePhotoUrl || null
              : existing.headstonePhotoUrl,
          notes: body.notes !== undefined ? body.notes || null : existing.notes,
        },
        include: {
          section: { select: { id: true, name: true, code: true, color: true } },
          interments: { orderBy: { createdAt: "desc" } },
          deeds: { orderBy: { createdAt: "desc" } },
        },
      });

      if (nextSectionBoundaryJson) {
        await tx.section.update({
          where: { id: existing.sectionId },
          data: { boundaryGeoJson: nextSectionBoundaryJson },
        });
      }

      return plotRec;
    });

    return Response.json(updated);
  } catch (error) {
    console.error("PATCH /api/plots/[id] error:", error);
    return Response.json({ error: "Failed to update plot" }, { status: 500 });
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
    const existing = await prisma.plot.findUnique({ where: { id } });
    if (existing?.headstonePhotoUrl) {
      await deleteLocalPlotPhoto(existing.headstonePhotoUrl);
    }

    await prisma.$transaction(async (tx) => {
      await tx.plot.delete({ where: { id } });

      if (existing) {
        // Shrink section boundary tightly around remaining plots (or clear if empty)
        const remainingPlots = await tx.plot.findMany({
          where: { sectionId: existing.sectionId },
          select: {
            lng: true,
            lat: true,
            widthFt: true,
            lengthFt: true,
            rotationDeg: true,
            geometryGeoJson: true,
          },
        });
        const shrunkBoundary = computeSectionBoundaryFromPlots(remainingPlots);
        await tx.section.update({
          where: { id: existing.sectionId },
          data: { boundaryGeoJson: JSON.stringify(shrunkBoundary) },
        });
      }
    });

    return Response.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/plots/[id] error:", error);
    return Response.json({ error: "Failed to delete plot" }, { status: 500 });
  }
}
