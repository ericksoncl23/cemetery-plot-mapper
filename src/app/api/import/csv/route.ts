import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/auth";
import {
  computeSectionBoundaryFromPlots,
  createPlotPolygon,
  findOverlappingPlot,
  findOverlappingSection,
} from "@/lib/geo";

/**
 * RFC-4180 compliant CSV parser supporting quoted commas, escaped quotes (""),
 * and multi-line quoted values (e.g. obituaries or grounds notes).
 */
function parseCsvRows(csvText: string): string[][] {
  const input = csvText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function parseOptionalNumber(raw: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalBool(raw: string): boolean | undefined {
  const v = raw.trim().toLowerCase();
  if (!v) return undefined;
  if (["yes", "true", "1", "y"].includes(v)) return true;
  if (["no", "false", "0", "n"].includes(v)) return false;
  return undefined;
}

function normalizePlotStatus(raw: string): string | undefined {
  const v = raw.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!v) return undefined;
  if (v === "AVAILABLE" || v === "AVAIL" || v === "OPEN") return "AVAILABLE";
  if (v === "RESERVED" || v === "DEEDED" || v === "RESERVEDDEEDED") return "RESERVED";
  if (v === "OCCUPIED" || v === "BURIED") return "OCCUPIED";
  if (v === "MAINTENANCE" || v === "HOLD" || v === "HOLDMAINTENANCE") return "MAINTENANCE";
  return undefined;
}

function normalizePlotType(raw: string): string | undefined {
  const v = raw.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!v) return undefined;
  if (v === "STANDARD" || v === "STANDARDCASKET" || v === "CASKET") return "STANDARD";
  if (v === "CREMATION" || v === "CREMATIONURN" || v === "URN" || v === "CREMAIN") return "CREMATION";
  if (v === "COMPANION" || v === "COMPANIONDOUBLE" || v === "DOUBLE") return "COMPANION";
  if (v === "MAUSOLEUM" || v === "MAUSOLEUMCRYPT" || v === "CRYPT") return "MAUSOLEUM";
  if (v === "VETERAN" || v === "VETERANSHONORSPACE" || v === "VETERANS") return "VETERAN";
  return undefined;
}

function normalizeIntermentType(raw: string): string | undefined {
  const v = raw.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!v) return undefined;
  if (v === "FULLBURIAL" || v === "FULL" || v === "CASKET" || v === "FULLCASKETBURIAL") return "FULL_BURIAL";
  if (v === "CREMATION" || v === "CREMATIONBURIAL" || v === "CREMAIN" || v === "CREMAINS") return "CREMATION";
  if (v === "INURNMENT" || v === "URN" || v === "URNINURNMENT") return "INURNMENT";
  if (v === "ENTOMBMENT" || v === "CRYPT" || v === "CRYPTENTOMBMENT") return "ENTOMBMENT";
  return undefined;
}

function normalizeDeedStatus(raw: string): string | undefined {
  const v = raw.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!v) return undefined;
  if (v === "ACTIVE") return "ACTIVE";
  if (v === "TRANSFERRED" || v === "TRANSFER") return "TRANSFERRED";
  if (v === "REVOKED" || v === "CANCELLED" || v === "CANCELED") return "REVOKED";
  return undefined;
}

export async function POST(request: Request) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const csvText = String(body.csvText || "");
    if (!csvText.trim()) {
      return Response.json(
        { error: "Paste or upload CSV rows to import." },
        { status: 400 }
      );
    }

    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      return Response.json(
        { error: "CSV must include a header row and at least one data row." },
        { status: 400 }
      );
    }

    const headers = rows[0].map((h) =>
      h.toLowerCase().replace(/[^a-z0-9]/g, "")
    );
    const colIdx = (candidates: string[]) => {
      for (const candidate of candidates) {
        const found = headers.indexOf(candidate);
        if (found >= 0) return found;
      }
      return -1;
    };

    // Plot locator columns
    const idxPlot = colIdx(["plotnumber", "plot", "plotid", "location"]);
    const idxBlock = colIdx(["block", "section", "sectioncode"]);
    const idxRow = colIdx(["row", "rowlabel"]);
    const idxLot = colIdx(["lot", "lotnumber"]);
    const idxGrave = colIdx(["grave", "gravenumber", "space"]);

    // Plot Overview columns
    const idxPlotStatus = colIdx(["status", "plotstatus"]);
    const idxPlotType = colIdx(["plottype", "gravetype"]);
    const idxPrice = colIdx(["price", "priceusd", "plotprice", "listedprice"]);
    const idxCapacity = colIdx(["capacity", "maxinterments"]);
    const idxMonument = colIdx(["monumenttype", "monument", "headstone", "marker"]);
    const idxPlotNotes = colIdx(["notes", "plotnotes", "groundsnotes", "remarks"]);
    const idxWidthFt = colIdx(["widthft", "width"]);
    const idxLengthFt = colIdx(["lengthft", "length"]);
    const idxRotationDeg = colIdx(["rotationdeg", "rotation", "angle", "bearing"]);

    // Burial / Interment columns
    const idxFirst = colIdx(["firstname", "first", "givenname"]);
    const idxMiddle = colIdx(["middlename", "middle", "mi"]);
    const idxLast = colIdx(["lastname", "last", "surname"]);
    const idxMaiden = colIdx(["maidenname", "maiden", "nee"]);
    const idxSuffix = colIdx(["suffix", "namesuffix"]);
    const idxBirth = colIdx(["birthdate", "birth", "dob", "born"]);
    const idxDeath = colIdx(["deathdate", "death", "dod", "died", "passing", "passingdate"]);
    const idxBurial = colIdx(["burialdate", "burial", "intermentdate"]);
    const idxIntermentType = colIdx(["intermenttype", "burialtype", "type"]);
    const idxVet = colIdx(["veteran", "isveteran", "military"]);
    const idxBranch = colIdx(["veteranbranch", "branch", "service", "militarybranch"]);
    const idxFuneralHome = colIdx(["funeralhome", "arrangements", "mortuary"]);
    const idxEpitaph = colIdx(["epitaph", "inscription", "headstoneepitaph"]);
    const idxObituary = colIdx(["obituary", "biography", "bio", "memorial"]);
    const idxIsPublic = colIdx(["ispublic", "public", "visible"]);

    // Deed (ROI) columns
    const idxDeedNumber = colIdx(["deednumber", "deedno", "deedid", "certificatenumber"]);
    const idxOwner = colIdx(["deedowner", "owner", "ownername", "deedholder"]);
    const idxOwnerPhone = colIdx(["ownerphone", "deedphone", "phone"]);
    const idxOwnerEmail = colIdx(["owneremail", "deedemail", "email"]);
    const idxOwnerAddress = colIdx(["owneraddress", "deedaddress", "address"]);
    const idxPurchaseDate = colIdx(["purchasedate", "deeddate", "issuedate"]);
    const idxPurchasePrice = colIdx(["purchaseprice", "deedprice", "consideration"]);
    const idxDeedStatus = colIdx(["deedstatus"]);
    const idxDeedNotes = colIdx(["deednotes", "deedremarks"]);

    const cemetery = await prisma.cemetery.findFirst({
      include: {
        sections: true,
        plots: {
          include: { section: true },
        },
      },
    });

    if (!cemetery) {
      return Response.json({ error: "No cemetery initialized" }, { status: 404 });
    }

    const plotByCode = new Map(
      cemetery.plots.map((p) => [p.plotNumber.toUpperCase(), p])
    );

    const getCell = (cells: string[], idx: number) =>
      idx >= 0 && idx < cells.length ? cells[idx] : "";

    let updatedPlots = 0;
    let importedInterments = 0;
    let updatedInterments = 0;
    let importedDeeds = 0;
    let updatedDeeds = 0;
    const unmatched: string[] = [];
    const rowErrors: string[] = [];
    const sectionsNeedingBoundaryRefresh = new Set<string>();

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const rawPlotCode = getCell(cells, idxPlot).toUpperCase();
      const rawBlock = getCell(cells, idxBlock).toUpperCase();
      const rawRow = getCell(cells, idxRow).toUpperCase();
      const rawLot = getCell(cells, idxLot);
      const rawGrave = getCell(cells, idxGrave);

      let matchedPlot = rawPlotCode ? plotByCode.get(rawPlotCode) : undefined;

      if (!matchedPlot && rawBlock && rawGrave) {
        matchedPlot = cemetery.plots.find(
          (p) =>
            p.section.code.toUpperCase() === rawBlock &&
            (!rawRow || p.rowLabel.toUpperCase() === rawRow) &&
            (!rawLot || p.lotNumber === rawLot) &&
            (p.graveNumber === rawGrave ||
              p.graveNumber === rawGrave.padStart(2, "0"))
        );
      }

      if (!matchedPlot) {
        unmatched.push(
          rawPlotCode ||
            `${rawBlock}${rawRow ? `-${rawRow}` : ""}${rawLot ? `-L${rawLot}` : ""}-G${rawGrave}` ||
            `Row ${r + 1}`
        );
        continue;
      }

      const plot = matchedPlot;

      // 1. Plot Overview Updates
      const explicitStatus = normalizePlotStatus(getCell(cells, idxPlotStatus));
      const explicitPlotType = normalizePlotType(getCell(cells, idxPlotType));
      const explicitPrice = parseOptionalNumber(getCell(cells, idxPrice));
      const explicitCapacity = parseOptionalNumber(getCell(cells, idxCapacity));
      const explicitMonument = getCell(cells, idxMonument);
      const explicitPlotNotes = getCell(cells, idxPlotNotes);
      const explicitWidthFt = parseOptionalNumber(getCell(cells, idxWidthFt));
      const explicitLengthFt = parseOptionalNumber(getCell(cells, idxLengthFt));
      const explicitRotationDeg = parseOptionalNumber(
        getCell(cells, idxRotationDeg)
      );

      const plotUpdateData: Record<string, unknown> = {};
      if (explicitStatus) plotUpdateData.status = explicitStatus;
      if (explicitPlotType) plotUpdateData.plotType = explicitPlotType;
      if (explicitPrice !== undefined && explicitPrice >= 0) {
        plotUpdateData.price = explicitPrice;
      }
      if (explicitCapacity !== undefined && explicitCapacity >= 1) {
        plotUpdateData.capacity = Math.min(8, Math.round(explicitCapacity));
      }
      if (explicitMonument) plotUpdateData.monumentType = explicitMonument;
      if (explicitPlotNotes) plotUpdateData.notes = explicitPlotNotes;

      // Geometry updates (with overlap validation)
      const nextWidth =
        explicitWidthFt !== undefined && explicitWidthFt >= 1
          ? explicitWidthFt
          : plot.widthFt;
      const nextLength =
        explicitLengthFt !== undefined && explicitLengthFt >= 1
          ? explicitLengthFt
          : plot.lengthFt;
      const nextRotation =
        explicitRotationDeg !== undefined
          ? explicitRotationDeg
          : plot.rotationDeg;

      const geometryChanged =
        nextWidth !== plot.widthFt ||
        nextLength !== plot.lengthFt ||
        nextRotation !== plot.rotationDeg;

      if (geometryChanged) {
        const nextPoly = createPlotPolygon(
          plot.lng,
          plot.lat,
          nextWidth,
          nextLength,
          nextRotation
        );
        const nextPolyJson = JSON.stringify(nextPoly);

        const plotConflict = findOverlappingPlot(
          nextPoly,
          cemetery.plots.filter((p) => p.id !== plot.id),
          { lng: plot.lng, lat: plot.lat }
        );
        if (plotConflict) {
          rowErrors.push(
            `Row ${r + 1} (${plot.plotNumber}): dimensions overlap Plot ${plotConflict.plotNumber}`
          );
        } else {
          const sectionPlots = cemetery.plots
            .filter((p) => p.sectionId === plot.sectionId)
            .map((p) =>
              p.id === plot.id
                ? {
                    lng: p.lng,
                    lat: p.lat,
                    widthFt: nextWidth,
                    lengthFt: nextLength,
                    rotationDeg: nextRotation,
                    geometryGeoJson: nextPolyJson,
                  }
                : p
            );
          const projectedBoundary = computeSectionBoundaryFromPlots(sectionPlots);
          const secConflict = findOverlappingSection(
            projectedBoundary,
            cemetery.sections.filter((s) => s.id !== plot.sectionId)
          );
          if (secConflict) {
            rowErrors.push(
              `Row ${r + 1} (${plot.plotNumber}): dimensions would overlap section ${secConflict.code}`
            );
          } else {
            plotUpdateData.widthFt = nextWidth;
            plotUpdateData.lengthFt = nextLength;
            plotUpdateData.rotationDeg = nextRotation;
            plotUpdateData.geometryGeoJson = nextPolyJson;
            plot.widthFt = nextWidth;
            plot.lengthFt = nextLength;
            plot.rotationDeg = nextRotation;
            plot.geometryGeoJson = nextPolyJson;
            sectionsNeedingBoundaryRefresh.add(plot.sectionId);
          }
        }
      }

      if (Object.keys(plotUpdateData).length > 0) {
        await prisma.plot.update({
          where: { id: plot.id },
          data: plotUpdateData,
        });
        if (typeof plotUpdateData.status === "string") {
          plot.status = plotUpdateData.status;
        }
        if (typeof plotUpdateData.price === "number") {
          plot.price = plotUpdateData.price;
        }
        updatedPlots++;
      }

      // 2. Deed (ROI) Create / Update
      const firstName = getCell(cells, idxFirst);
      const lastName = getCell(cells, idxLast);
      const ownerName = getCell(cells, idxOwner);
      const deedNumberRaw = getCell(cells, idxDeedNumber);
      const ownerPhone = getCell(cells, idxOwnerPhone);
      const ownerEmail = getCell(cells, idxOwnerEmail);
      const ownerAddress = getCell(cells, idxOwnerAddress);
      const purchaseDateRaw = getCell(cells, idxPurchaseDate);
      const purchasePriceRaw = parseOptionalNumber(
        getCell(cells, idxPurchasePrice)
      );
      const deedStatusRaw = normalizeDeedStatus(getCell(cells, idxDeedStatus));
      const deedNotesRaw = getCell(cells, idxDeedNotes);

      if (ownerName || deedNumberRaw) {
        const existingDeed = deedNumberRaw
          ? await prisma.deed.findUnique({
              where: { deedNumber: deedNumberRaw },
            })
          : null;

        if (existingDeed && existingDeed.plotId !== plot.id) {
          rowErrors.push(
            `Row ${r + 1} (${plot.plotNumber}): deed "${deedNumberRaw}" already belongs to another plot`
          );
        } else if (existingDeed) {
          await prisma.deed.update({
            where: { id: existingDeed.id },
            data: {
              ownerName: ownerName || existingDeed.ownerName,
              ownerPhone: ownerPhone || existingDeed.ownerPhone,
              ownerEmail: ownerEmail || existingDeed.ownerEmail,
              ownerAddress: ownerAddress || existingDeed.ownerAddress,
              purchaseDate: purchaseDateRaw || existingDeed.purchaseDate,
              purchasePrice:
                purchasePriceRaw !== undefined
                  ? purchasePriceRaw
                  : existingDeed.purchasePrice,
              status: deedStatusRaw || existingDeed.status,
              notes: deedNotesRaw || existingDeed.notes,
            },
          });
          updatedDeeds++;
        } else if (ownerName) {
          await prisma.deed.create({
            data: {
              plotId: plot.id,
              deedNumber:
                deedNumberRaw ||
                `ROI-IMP-${Date.now().toString().slice(-5)}-${r}`,
              ownerName,
              ownerPhone: ownerPhone || null,
              ownerEmail: ownerEmail || null,
              ownerAddress: ownerAddress || null,
              purchaseDate:
                purchaseDateRaw || new Date().toISOString().slice(0, 10),
              purchasePrice:
                purchasePriceRaw !== undefined
                  ? purchasePriceRaw
                  : plot.price,
              status: deedStatusRaw || "ACTIVE",
              notes: deedNotesRaw || null,
            },
          });
          importedDeeds++;

          if (
            !explicitStatus &&
            plot.status === "AVAILABLE" &&
            !(firstName && lastName)
          ) {
            await prisma.plot.update({
              where: { id: plot.id },
              data: { status: "RESERVED" },
            });
            plot.status = "RESERVED";
          }
        }
      }

      // 3. Burial / Interment Create or Update (prevents duplicates on round-trip re-import)
      if (firstName && lastName) {
        const isVet = parseOptionalBool(getCell(cells, idxVet));
        const isPublicVal = parseOptionalBool(getCell(cells, idxIsPublic));
        const rawIntermentType = getCell(cells, idxIntermentType);
        const normalizedBurialType = normalizeIntermentType(rawIntermentType);
        const middleNameVal = getCell(cells, idxMiddle);
        const maidenNameVal = getCell(cells, idxMaiden);
        const suffixVal = getCell(cells, idxSuffix);
        const birthDateVal = getCell(cells, idxBirth);
        const deathDateVal = getCell(cells, idxDeath);
        const burialDateVal = getCell(cells, idxBurial);
        const branchVal = getCell(cells, idxBranch);
        const funeralHomeVal = getCell(cells, idxFuneralHome);
        const epitaphVal = getCell(cells, idxEpitaph);
        const obituaryVal = getCell(cells, idxObituary);

        const existingInterments = await prisma.interment.findMany({
          where: { plotId: plot.id },
        });
        const existingMatch = existingInterments.find(
          (i) =>
            i.firstName.trim().toLowerCase() === firstName.toLowerCase() &&
            i.lastName.trim().toLowerCase() === lastName.toLowerCase()
        );

        if (existingMatch) {
          await prisma.interment.update({
            where: { id: existingMatch.id },
            data: {
              middleName: middleNameVal || existingMatch.middleName,
              maidenName: maidenNameVal || existingMatch.maidenName,
              suffix: suffixVal || existingMatch.suffix,
              birthDate: birthDateVal || existingMatch.birthDate,
              deathDate: deathDateVal || existingMatch.deathDate,
              burialDate: burialDateVal || existingMatch.burialDate,
              intermentType:
                normalizedBurialType || existingMatch.intermentType,
              isVeteran: isVet !== undefined ? isVet : existingMatch.isVeteran,
              veteranBranch: branchVal || existingMatch.veteranBranch,
              funeralHome: funeralHomeVal || existingMatch.funeralHome,
              epitaph: epitaphVal || existingMatch.epitaph,
              obituary: obituaryVal || existingMatch.obituary,
              isPublic:
                isPublicVal !== undefined
                  ? isPublicVal
                  : existingMatch.isPublic,
            },
          });
          updatedInterments++;
        } else {
          await prisma.interment.create({
            data: {
              plotId: plot.id,
              firstName,
              middleName: middleNameVal || null,
              lastName,
              maidenName: maidenNameVal || null,
              suffix: suffixVal || null,
              birthDate: birthDateVal || null,
              deathDate: deathDateVal || null,
              burialDate: burialDateVal || null,
              intermentType: normalizedBurialType || "FULL_BURIAL",
              isVeteran: isVet ?? false,
              veteranBranch: branchVal || null,
              funeralHome: funeralHomeVal || null,
              epitaph: epitaphVal || null,
              obituary: obituaryVal || null,
              isPublic: isPublicVal ?? true,
            },
          });
          importedInterments++;
        }

        if (!explicitStatus) {
          await prisma.plot.update({
            where: { id: plot.id },
            data: { status: "OCCUPIED" },
          });
          plot.status = "OCCUPIED";
        }
      }
    }

    // Recompute section boundaries for any sections whose plot dimensions changed
    for (const secId of sectionsNeedingBoundaryRefresh) {
      const secPlots = await prisma.plot.findMany({
        where: { sectionId: secId },
        select: {
          lng: true,
          lat: true,
          widthFt: true,
          lengthFt: true,
          rotationDeg: true,
          geometryGeoJson: true,
        },
      });
      if (secPlots.length > 0) {
        const updatedBoundary = computeSectionBoundaryFromPlots(secPlots);
        await prisma.section.update({
          where: { id: secId },
          data: { boundaryGeoJson: JSON.stringify(updatedBoundary) },
        });
      }
    }

    return Response.json({
      updatedPlots,
      importedInterments,
      updatedInterments,
      importedDeeds,
      updatedDeeds,
      unmatchedCount: unmatched.length,
      unmatchedSample: unmatched.slice(0, 5),
      errorCount: rowErrors.length,
      errorSample: rowErrors.slice(0, 5),
    });
  } catch (error) {
    console.error("POST /api/import/csv error:", error);
    return Response.json(
      { error: "Failed to import CSV records" },
      { status: 500 }
    );
  }
}
