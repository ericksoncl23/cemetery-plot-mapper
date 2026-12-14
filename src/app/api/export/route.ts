import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/auth";

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  let str = String(val);
  // Neutralize spreadsheet formula injection on string cells without altering numeric fields (e.g. negative longitudes)
  if (typeof val === "string" && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const format = request.nextUrl.searchParams.get("format") || "geojson";
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {

    const plots = await prisma.plot.findMany({
      orderBy: { plotNumber: "asc" },
      include: {
        section: true,
        interments: true,
        deeds: true,
      },
    });

    if (format === "csv") {
      const headers = [
        "PlotNumber",
        "Block",
        "SectionName",
        "Row",
        "Lot",
        "Grave",
        "Status",
        "PlotType",
        "Price",
        "Capacity",
        "MonumentType",
        "Notes",
        "WidthFt",
        "LengthFt",
        "RotationDeg",
        "Latitude",
        "Longitude",
        "FirstName",
        "MiddleName",
        "LastName",
        "MaidenName",
        "Suffix",
        "BirthDate",
        "DeathDate",
        "BurialDate",
        "IntermentType",
        "Veteran",
        "VeteranBranch",
        "FuneralHome",
        "Epitaph",
        "Obituary",
        "IsPublic",
        "DeedNumber",
        "DeedOwner",
        "OwnerPhone",
        "OwnerEmail",
        "OwnerAddress",
        "PurchaseDate",
        "PurchasePrice",
        "DeedStatus",
        "DeedNotes",
      ];

      const rows: string[] = [];
      for (const p of plots) {
        const rowCount = Math.max(1, p.interments.length, p.deeds.length);
        for (let idx = 0; idx < rowCount; idx++) {
          const interment = p.interments[idx];
          const deed = p.deeds[idx];
          const isPrimaryRow = idx === 0;

          rows.push(
            [
              p.plotNumber,
              p.section.code,
              p.section.name,
              p.rowLabel,
              p.lotNumber || "",
              p.graveNumber,
              isPrimaryRow ? p.status : "",
              isPrimaryRow ? p.plotType : "",
              isPrimaryRow ? p.price : "",
              isPrimaryRow ? p.capacity : "",
              isPrimaryRow ? p.monumentType || "" : "",
              isPrimaryRow ? p.notes || "" : "",
              isPrimaryRow ? p.widthFt : "",
              isPrimaryRow ? p.lengthFt : "",
              isPrimaryRow ? p.rotationDeg : "",
              isPrimaryRow ? p.lat : "",
              isPrimaryRow ? p.lng : "",
              interment?.firstName || "",
              interment?.middleName || "",
              interment?.lastName || "",
              interment?.maidenName || "",
              interment?.suffix || "",
              interment?.birthDate || "",
              interment?.deathDate || "",
              interment?.burialDate || "",
              interment?.intermentType || "",
              interment ? (interment.isVeteran ? "Yes" : "No") : "",
              interment?.veteranBranch || "",
              interment?.funeralHome || "",
              interment?.epitaph || "",
              interment?.obituary || "",
              interment ? (interment.isPublic ? "Yes" : "No") : "",
              deed?.deedNumber || "",
              deed?.ownerName || "",
              deed?.ownerPhone || "",
              deed?.ownerEmail || "",
              deed?.ownerAddress || "",
              deed?.purchaseDate || "",
              deed ? deed.purchasePrice : "",
              deed?.status || "",
              deed?.notes || "",
            ]
              .map(escapeCsvCell)
              .join(",")
          );
        }
      }

      const csv = [headers.join(","), ...rows].join("\n");

      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="cemetery-plots-export.csv"`,
        },
      });
    }

    // Default: GeoJSON FeatureCollection
    const features = plots.map((p) => ({
      type: "Feature",
      id: p.id,
      geometry: JSON.parse(p.geometryGeoJson),
      properties: {
        id: p.id,
        plotNumber: p.plotNumber,
        sectionName: p.section.name,
        sectionCode: p.section.code,
        rowLabel: p.rowLabel,
        lotNumber: p.lotNumber,
        graveNumber: p.graveNumber,
        plotType: p.plotType,
        status: p.status,
        capacity: p.capacity,
        intermentCount: p.interments.length,
        price: p.price,
        widthFt: p.widthFt,
        lengthFt: p.lengthFt,
        rotationDeg: p.rotationDeg,
        deedOwner: p.deeds[0]?.ownerName || null,
        decedents: p.interments
          .map((i) => `${i.firstName} ${i.lastName}`)
          .join(", "),
      },
    }));

    const geojson = {
      type: "FeatureCollection",
      features,
    };

    return new Response(JSON.stringify(geojson, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/geo+json; charset=utf-8",
        "Content-Disposition": `attachment; filename="cemetery-gis-plots.geojson"`,
      },
    });
  } catch (error) {
    console.error("GET /api/export error:", error);
    return Response.json({ error: "Export failed" }, { status: 500 });
  }
}
