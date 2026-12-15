import { prisma } from "@/lib/prisma";
import {
  computeBoundingBoxDegrees,
  computeSectionBoundaryFromPlots,
  findOverlappingPlot,
  findOverlappingSection,
  generatePlotGrid,
  GridGeneratorParams,
} from "@/lib/geo";
import { requireWriteStaffApi } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

interface BatchGenerateRequest extends GridGeneratorParams {
  cemeteryId: string;
  sectionMode: "NEW" | "EXISTING";
  sectionId?: string;
  sectionName?: string;
  sectionColor?: string;
  sectionDescription?: string;
}

export async function POST(request: Request) {
  const auth = await requireWriteStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await request.json()) as BatchGenerateRequest;

    if (!body.cemeteryId) {
      return Response.json(
        { error: "cemeteryId is required" },
        { status: 400 }
      );
    }

    if (
      typeof body.originLat !== "number" ||
      typeof body.originLng !== "number"
    ) {
      return Response.json(
        { error: "Click on the map to choose a grid origin point first." },
        { status: 400 }
      );
    }

    let targetSectionCode = body.sectionCode?.trim().toUpperCase() || "SEC";
    let existingSectionMeta: { id: string; name: string; code: string } | null =
      null;

    if (body.sectionMode === "EXISTING") {
      if (!body.sectionId) {
        return Response.json(
          { error: "Please select an existing section." },
          { status: 400 }
        );
      }
      const existingSec = await prisma.section.findUnique({
        where: { id: body.sectionId },
        select: { id: true, name: true, code: true },
      });
      if (!existingSec) {
        return Response.json(
          { error: "Selected section not found." },
          { status: 404 }
        );
      }
      existingSectionMeta = existingSec;
      targetSectionCode = existingSec.code;
    } else {
      if (!body.sectionName?.trim() || !targetSectionCode) {
        return Response.json(
          { error: "Section name and short code are required for a new section." },
          { status: 400 }
        );
      }
      const codeConflict = await prisma.section.findUnique({
        where: {
          cemeteryId_code: {
            cemeteryId: body.cemeteryId,
            code: targetSectionCode,
          },
        },
      });
      if (codeConflict) {
        return Response.json(
          {
            error: `Section code "${targetSectionCode}" already exists. Choose a unique code or append to the existing section.`,
          },
          { status: 409 }
        );
      }
    }

    const generated = generatePlotGrid({
      ...body,
      sectionCode: targetSectionCode,
    });

    // Prevent sections from overlapping on the map
    const otherSections = await prisma.section.findMany({
      where:
        body.sectionMode === "EXISTING" && body.sectionId
          ? { cemeteryId: body.cemeteryId, id: { not: body.sectionId } }
          : { cemeteryId: body.cemeteryId },
      select: { id: true, name: true, code: true, boundaryGeoJson: true },
    });

    let projectedBoundary = generated.boundary;
    if (body.sectionMode === "EXISTING" && body.sectionId) {
      const existingSectionPlots = await prisma.plot.findMany({
        where: { sectionId: body.sectionId },
        select: {
          lng: true,
          lat: true,
          widthFt: true,
          lengthFt: true,
          rotationDeg: true,
          geometryGeoJson: true,
        },
      });
      projectedBoundary = computeSectionBoundaryFromPlots([
        ...existingSectionPlots,
        ...generated.plots.map((p) => ({
          lng: p.lng,
          lat: p.lat,
          widthFt: p.widthFt,
          lengthFt: p.lengthFt,
          rotationDeg: p.rotationDeg,
          geometryGeoJson: JSON.stringify(p.geometry),
        })),
      ]);
    }

    const sectionConflict = findOverlappingSection(
      projectedBoundary,
      otherSections
    );
    if (sectionConflict) {
      const targetLabel =
        body.sectionMode === "EXISTING" && existingSectionMeta
          ? `"${existingSectionMeta.name}" (${existingSectionMeta.code})`
          : `"${body.sectionName?.trim() || targetSectionCode}" (${targetSectionCode})`;
      return Response.json(
        {
          error: `Adding these plots to section ${targetLabel} would overlap section "${sectionConflict.name}" (${sectionConflict.code}). Move the plot section or adjust rows/columns so sections do not overlap.`,
        },
        { status: 409 }
      );
    }

    // SQL bounding-box prefilter around all generated plots before exact polygon overlap checks
    const gridBbox = computeBoundingBoxDegrees(
      generated.plots.map((p) => ({ lat: p.lat, lng: p.lng })),
      Math.max(body.widthFt || 4, body.lengthFt || 8.5) * 2 + 40
    );
    const nearbyPlots = await prisma.plot.findMany({
      where: {
        cemeteryId: body.cemeteryId,
        lat: { gte: gridBbox.minLat, lte: gridBbox.maxLat },
        lng: { gte: gridBbox.minLng, lte: gridBbox.maxLng },
      },
      select: {
        id: true,
        plotNumber: true,
        lat: true,
        lng: true,
        geometryGeoJson: true,
      },
    });
    for (const p of generated.plots) {
      const plotConflict = findOverlappingPlot(p.geometry, nearbyPlots, {
        lng: p.lng,
        lat: p.lat,
      });
      if (plotConflict) {
        return Response.json(
          {
            error: `Generated plot ${p.plotNumber} would overlap existing Plot ${plotConflict.plotNumber}. Move the plot section or adjust rows/columns.`,
          },
          { status: 409 }
        );
      }
    }

    const candidateNumbers = generated.plots.map((p) => p.plotNumber);
    const existingPlots = await prisma.plot.findMany({
      where: {
        cemeteryId: body.cemeteryId,
        plotNumber: { in: candidateNumbers },
      },
      select: { plotNumber: true },
    });

    if (existingPlots.length > 0) {
      const sample = existingPlots
        .slice(0, 3)
        .map((p) => p.plotNumber)
        .join(", ");
      return Response.json(
        {
          error: `Plot number collision (${sample}). Increase the Starting Row or Starting Plot number to avoid duplicates.`,
        },
        { status: 409 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      let sectionId = body.sectionId!;

      if (body.sectionMode === "NEW") {
        const createdSection = await tx.section.create({
          data: {
            cemeteryId: body.cemeteryId,
            name: body.sectionName!.trim(),
            code: targetSectionCode,
            color: body.sectionColor || "#10b981",
            description: body.sectionDescription?.trim() || null,
            boundaryGeoJson: JSON.stringify(generated.boundary),
          },
        });
        sectionId = createdSection.id;
      }

      await tx.plot.createMany({
        data: generated.plots.map((p) => ({
          cemeteryId: body.cemeteryId,
          sectionId,
          plotNumber: p.plotNumber,
          rowLabel: p.rowLabel,
          lotNumber: p.lotNumber,
          graveNumber: p.graveNumber,
          plotType: p.plotType,
          status: p.status,
          capacity: p.capacity,
          price: p.price,
          widthFt: p.widthFt,
          lengthFt: p.lengthFt,
          rotationDeg: p.rotationDeg,
          lat: p.lat,
          lng: p.lng,
          geometryGeoJson: JSON.stringify(p.geometry),
        })),
      });

      if (body.sectionMode === "EXISTING") {
        await tx.section.update({
          where: { id: sectionId },
          data: { boundaryGeoJson: JSON.stringify(projectedBoundary) },
        });
      }

      return { sectionId, createdCount: generated.plots.length };
    });

    await logAudit({
      actor: auth.user,
      action: "BATCH_CREATE",
      entityType: "PLOT",
      entityId: result.sectionId,
      summary: `Batch-generated ${result.createdCount} plots in section ${targetSectionCode}`,
      after: {
        sectionId: result.sectionId,
        sectionCode: targetSectionCode,
        createdCount: result.createdCount,
      },
    });

    return Response.json(result, { status: 201 });
  } catch (error) {
    console.error("POST /api/plots/batch-generate error:", error);
    return Response.json(
      { error: "Failed to batch-generate plot grid" },
      { status: 500 }
    );
  }
}
