import { prisma } from "@/lib/prisma";
import {
  computeSectionBoundaryFromPlots,
  createPlotPolygon,
  findOverlappingPlot,
  findOverlappingSection,
  GeoJsonPolygon,
} from "@/lib/geo";
import { requireStaffApi } from "@/lib/auth";

export async function POST(request: Request) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const {
      cemeteryId,
      sectionId,
      plotNumber,
      rowLabel = "A",
      lotNumber = null,
      graveNumber = "01",
      plotType = "STANDARD",
      status = "AVAILABLE",
      capacity = 1,
      price = 2400,
      widthFt = 4.0,
      lengthFt = 8.5,
      rotationDeg = 87,
      lat,
      lng,
      monumentType = null,
      notes = null,
    } = body;

    if (!cemeteryId || !sectionId || !plotNumber || typeof lat !== "number" || typeof lng !== "number") {
      return Response.json(
        { error: "cemeteryId, sectionId, plotNumber, lat, and lng are required" },
        { status: 400 }
      );
    }

    const duplicate = await prisma.plot.findUnique({
      where: {
        cemeteryId_plotNumber: {
          cemeteryId,
          plotNumber: String(plotNumber).trim(),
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
      return Response.json({ error: "Target section not found." }, { status: 404 });
    }

    const polygon = body.geometryGeoJson
      ? typeof body.geometryGeoJson === "string"
        ? body.geometryGeoJson
        : JSON.stringify(body.geometryGeoJson)
      : JSON.stringify(
          createPlotPolygon(lng, lat, Number(widthFt), Number(lengthFt), Number(rotationDeg))
        );

    // Check whether adding this plot overlaps another plot or causes section overlap
    const [cemeteryPlots, otherSections] = await Promise.all([
      prisma.plot.findMany({
        where: { cemeteryId },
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
        where: { cemeteryId, id: { not: sectionId } },
        select: { id: true, name: true, code: true, boundaryGeoJson: true },
      }),
    ]);

    const newPlotPoly = JSON.parse(polygon) as GeoJsonPolygon;
    const overlappingPlot = findOverlappingPlot(newPlotPoly, cemeteryPlots, {
      lng: Number(lng),
      lat: Number(lat),
    });
    if (overlappingPlot) {
      return Response.json(
        {
          error: `Cannot place plot here because it overlaps Plot ${overlappingPlot.plotNumber}.`,
        },
        { status: 409 }
      );
    }

    const existingSectionPlots = cemeteryPlots.filter(
      (p) => p.sectionId === sectionId
    );

    const projectedBoundary = computeSectionBoundaryFromPlots([
      ...existingSectionPlots,
      {
        lng: Number(lng),
        lat: Number(lat),
        widthFt: Number(widthFt),
        lengthFt: Number(lengthFt),
        rotationDeg: Number(rotationDeg),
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
          plotNumber: String(plotNumber).trim(),
          rowLabel: String(rowLabel).trim(),
          lotNumber: lotNumber ? String(lotNumber).trim() : null,
          graveNumber: String(graveNumber).trim(),
          plotType,
          status,
          capacity: Number(capacity),
          price: Number(price),
          widthFt: Number(widthFt),
          lengthFt: Number(lengthFt),
          rotationDeg: Number(rotationDeg),
          lat: Number(lat),
          lng: Number(lng),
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

    return Response.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/plots error:", error);
    return Response.json({ error: "Failed to create plot" }, { status: 500 });
  }
}
