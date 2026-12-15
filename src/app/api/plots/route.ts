import { prisma } from "@/lib/prisma";
import {
  computeBoundingBoxDegrees,
  computeSectionBoundaryFromPlots,
  createPlotPolygon,
  findOverlappingPlot,
  findOverlappingSection,
  GeoJsonPolygon,
} from "@/lib/geo";
import { requireWriteStaffApi } from "@/lib/auth";
import { createPlotSchema, parseJsonBody } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(request, createPlotSchema);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data;

    const {
      cemeteryId,
      sectionId,
      plotNumber,
      rowLabel,
      lotNumber = null,
      graveNumber,
      plotType,
      status,
      capacity,
      price,
      widthFt,
      lengthFt,
      rotationDeg,
      lat,
      lng,
      monumentType = null,
      notes = null,
    } = body;

    const duplicate = await prisma.plot.findUnique({
      where: {
        cemeteryId_plotNumber: {
          cemeteryId,
          plotNumber,
        },
      },
    });

    if (duplicate) {
      return Response.json(
        { error: `Plot "${plotNumber}" already exists in this cemetery.` },
        { status: 409 }
      );
    }

    const targetSection = await prisma.section.findUnique({
      where: { id: sectionId },
      select: { id: true, name: true, code: true },
    });
    if (!targetSection) {
      return Response.json(
        { error: "Target section not found." },
        { status: 404 }
      );
    }

    const polygon = body.geometryGeoJson
      ? typeof body.geometryGeoJson === "string"
        ? body.geometryGeoJson
        : JSON.stringify(body.geometryGeoJson)
      : JSON.stringify(
          createPlotPolygon(lng, lat, widthFt, lengthFt, rotationDeg)
        );

    // SQL bounding-box prefilter for nearby plots (avoids loading entire cemetery)
    const bufferFt = Math.max(widthFt, lengthFt) * 2 + 40;
    const bbox = computeBoundingBoxDegrees([{ lat, lng }], bufferFt);

    const [nearbyPlots, existingSectionPlots, otherSections] =
      await Promise.all([
        prisma.plot.findMany({
          where: {
            cemeteryId,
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
          where: { sectionId },
          select: {
            lng: true,
            lat: true,
            widthFt: true,
            lengthFt: true,
            rotationDeg: true,
            geometryGeoJson: true,
          },
        }),
        prisma.section.findMany({
          where: { cemeteryId, id: { not: sectionId } },
          select: { id: true, name: true, code: true, boundaryGeoJson: true },
        }),
      ]);

    const newPlotPoly = JSON.parse(polygon) as GeoJsonPolygon;
    const overlappingPlot = findOverlappingPlot(newPlotPoly, nearbyPlots, {
      lng,
      lat,
    });
    if (overlappingPlot) {
      return Response.json(
        {
          error: `Cannot place plot here because it overlaps Plot ${overlappingPlot.plotNumber}.`,
        },
        { status: 409 }
      );
    }

    const projectedBoundary = computeSectionBoundaryFromPlots([
      ...existingSectionPlots,
      {
        lng,
        lat,
        widthFt,
        lengthFt,
        rotationDeg,
        geometryGeoJson: polygon,
      },
    ]);

    const conflict = findOverlappingSection(projectedBoundary, otherSections);
    if (conflict) {
      return Response.json(
        {
          error: `Adding this plot would cause section "${targetSection.name}" (${targetSection.code}) to overlap section "${conflict.name}" (${conflict.code}). Place the plot away from other sections.`,
        },
        { status: 409 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const plotRec = await tx.plot.create({
        data: {
          cemeteryId,
          sectionId,
          plotNumber,
          rowLabel,
          lotNumber,
          graveNumber,
          plotType,
          status,
          capacity,
          price,
          widthFt,
          lengthFt,
          rotationDeg,
          lat,
          lng,
          geometryGeoJson: polygon,
          monumentType,
          notes,
        },
        include: {
          section: { select: { id: true, name: true, code: true, color: true } },
          interments: true,
          deeds: true,
        },
      });

      await tx.section.update({
        where: { id: sectionId },
        data: { boundaryGeoJson: JSON.stringify(projectedBoundary) },
      });

      return plotRec;
    });

    await logAudit({
      actor: auth.user,
      action: "CREATE",
      entityType: "PLOT",
      entityId: created.id,
      summary: `Created plot ${created.plotNumber} in section ${targetSection.code}`,
      after: {
        plotNumber: created.plotNumber,
        sectionId: created.sectionId,
        lat: created.lat,
        lng: created.lng,
        status: created.status,
      },
    });

    return Response.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/plots error:", error);
    return Response.json({ error: "Failed to create plot" }, { status: 500 });
  }
}
