import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  computeBoundingBoxDegrees,
  computeSectionBoundaryFromPlots,
  createPlotPolygon,
  findOverlappingPlot,
  findOverlappingSection,
  GeoJsonPolygon,
} from "@/lib/geo";
import { getAuthenticatedStaff, requireWriteStaffApi } from "@/lib/auth";
import { deleteLocalPlotPhoto } from "@/lib/uploads";
import { parseJsonBody, updatePlotSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const mode = request.nextUrl.searchParams.get("mode");
    const staff = mode === "public" ? null : await getAuthenticatedStaff();
    const isPublic = mode === "public" || !staff;

    const plot = await prisma.plot.findUnique({
      where: { id },
      include: {
        section: { select: { id: true, name: true, code: true, color: true } },
        interments: isPublic
          ? { where: { isPublic: true }, orderBy: { deathDate: "desc" } }
          : { orderBy: { createdAt: "desc" } },
        deeds: isPublic ? false : { orderBy: { createdAt: "desc" } },
      },
    });

    if (!plot) {
      return Response.json({ error: "Plot not found" }, { status: 404 });
    }

    if (isPublic) {
      return Response.json({
        ...plot,
        notes: null,
        deeds: [],
      });
    }

    return Response.json(plot);
  } catch (error) {
    console.error("GET /api/plots/[id] error:", error);
    return Response.json({ error: "Failed to load plot" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await params;
    const parsed = await parseJsonBody(request, updatePlotSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data;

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
      const bufferFt = Math.max(nextWidth, nextLength) * 2 + 40;
      const bbox = computeBoundingBoxDegrees(
        [{ lat: nextLat, lng: nextLng }],
        bufferFt
      );

      const [currentSection, nearbyPlots, sectionPlots, otherSections] =
        await Promise.all([
          prisma.section.findUnique({
            where: { id: existing.sectionId },
            select: { id: true, name: true, code: true },
          }),
          prisma.plot.findMany({
            where: {
              cemeteryId: existing.cemeteryId,
              id: { not: id },
              lat: { gte: bbox.minLat, lte: bbox.maxLat },
              lng: { gte: bbox.minLng, lte: bbox.maxLng },
            },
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
          prisma.plot.findMany({
            where: { sectionId: existing.sectionId },
            select: {
              id: true,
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

      const nextPoly = JSON.parse(geometryGeoJson) as GeoJsonPolygon;
      const overlappingPlot = findOverlappingPlot(nextPoly, nearbyPlots, {
        lng: nextLng,
        lat: nextLat,
      });
      if (overlappingPlot) {
        return Response.json(
          {
            error: `Cannot place plot here because it overlaps Plot ${overlappingPlot.plotNumber}.`,
          },
          { status: 409 }
        );
      }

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

    const isMoveOnly =
      (nextLat !== existing.lat || nextLng !== existing.lng) &&
      body.status === undefined &&
      body.price === undefined;

    await logAudit({
      actor: auth.user,
      action: isMoveOnly ? "MOVE" : "UPDATE",
      entityType: "PLOT",
      entityId: updated.id,
      summary: isMoveOnly
        ? `Moved plot ${updated.plotNumber} to (${updated.lat.toFixed(6)}, ${updated.lng.toFixed(6)})`
        : `Updated plot ${updated.plotNumber} (${updated.status})`,
      before: {
        plotNumber: existing.plotNumber,
        status: existing.status,
        price: existing.price,
        lat: existing.lat,
        lng: existing.lng,
        widthFt: existing.widthFt,
        lengthFt: existing.lengthFt,
        rotationDeg: existing.rotationDeg,
      },
      after: {
        plotNumber: updated.plotNumber,
        status: updated.status,
        price: updated.price,
        lat: updated.lat,
        lng: updated.lng,
        widthFt: updated.widthFt,
        lengthFt: updated.lengthFt,
        rotationDeg: updated.rotationDeg,
      },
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
  const auth = await requireWriteStaffApi();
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

    if (existing) {
      await logAudit({
        actor: auth.user,
        action: "DELETE",
        entityType: "PLOT",
        entityId: id,
        summary: `Deleted plot ${existing.plotNumber}`,
        before: {
          plotNumber: existing.plotNumber,
          sectionId: existing.sectionId,
          status: existing.status,
          lat: existing.lat,
          lng: existing.lng,
        },
      });
    }

    return Response.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/plots/[id] error:", error);
    return Response.json({ error: "Failed to delete plot" }, { status: 500 });
  }
}
