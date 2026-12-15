export const FEET_TO_METERS = 0.3048;
export const METERS_TO_FEET = 1 / FEET_TO_METERS;

export type LngLatTuple = [number, number]; // [lng, lat]

export interface GeoJsonPolygon {
  type: "Polygon";
  coordinates: LngLatTuple[][];
}

export interface GeoJsonLineString {
  type: "LineString";
  coordinates: LngLatTuple[];
}

export interface GridGeneratorParams {
  originLng: number;
  originLat: number;
  bearingDeg: number; // Direction along each row (0 = North, 90 = East)
  rows: number;
  cols: number;
  widthFt: number; // Width of each plot along the row
  lengthFt: number; // Length of each plot perpendicular to the row
  colGapFt: number; // Spacing between adjacent plots in a row
  rowGapFt: number; // Walkway spacing between rows
  sectionCode: string;
  rowLabelStyle: "ALPHA" | "NUMERIC";
  rowStartNumber: number; // 1-based (1 -> A or 1)
  plotStartNumber: number; // 1-based
  numberingDirection: "LEFT_TO_RIGHT" | "SERPENTINE";
  plotsPerLot: number; // 0 or 1 = simple row-plot numbering; >=2 = group into numbered family lots
  lotStartNumber: number; // e.g., 101
  plotType: "STANDARD" | "CREMATION" | "COMPANION" | "MAUSOLEUM" | "VETERAN";
  defaultStatus: "AVAILABLE" | "RESERVED" | "OCCUPIED" | "MAINTENANCE";
  defaultPrice: number;
  capacity: number;
}

export interface GeneratedPlotCandidate {
  plotNumber: string;
  rowLabel: string;
  lotNumber: string | null;
  graveNumber: string;
  rowIndex: number;
  colIndex: number;
  lat: number;
  lng: number;
  widthFt: number;
  lengthFt: number;
  rotationDeg: number;
  plotType: GridGeneratorParams["plotType"];
  status: GridGeneratorParams["defaultStatus"];
  price: number;
  capacity: number;
  geometry: GeoJsonPolygon;
}

/**
 * High-accuracy WGS84 meters-per-degree conversion at a given latitude.
 */
export function metersPerDegree(latDeg: number): {
  metersPerDegLat: number;
  metersPerDegLng: number;
} {
  const latRad = (latDeg * Math.PI) / 180;
  const metersPerDegLat =
    111132.92 -
    559.82 * Math.cos(2 * latRad) +
    1.175 * Math.cos(4 * latRad);
  const metersPerDegLng =
    111412.84 * Math.cos(latRad) - 93.5 * Math.cos(3 * latRad);
  return { metersPerDegLat, metersPerDegLng };
}

/**
 * Offset a WGS84 [lng, lat] coordinate by (eastFeet, northFeet).
 */
export function offsetLngLatByFeet(
  originLng: number,
  originLat: number,
  eastFeet: number,
  northFeet: number
): LngLatTuple {
  const { metersPerDegLat, metersPerDegLng } = metersPerDegree(originLat);
  const eastMeters = eastFeet * FEET_TO_METERS;
  const northMeters = northFeet * FEET_TO_METERS;
  const dLng = eastMeters / metersPerDegLng;
  const dLat = northMeters / metersPerDegLat;
  return [
    Number((originLng + dLng).toFixed(8)),
    Number((originLat + dLat).toFixed(8)),
  ];
}

/**
 * Convert a 1-based index into spreadsheet-style alphabetic labels (1->A, 26->Z, 27->AA).
 */
export function indexToAlphaLabel(index1Based: number): string {
  let n = Math.max(1, Math.floor(index1Based));
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

/**
 * Create a closed GeoJSON Polygon rectangle centered at [centerLng, centerLat].
 * `bearingDeg` is the compass angle along the row (width axis).
 * The perpendicular grave length axis runs along `bearingDeg + 90`.
 */
export function createPlotPolygon(
  centerLng: number,
  centerLat: number,
  widthFt: number,
  lengthFt: number,
  bearingDeg: number
): GeoJsonPolygon {
  const theta = (bearingDeg * Math.PI) / 180;
  // Unit vector along row (compass bearing theta: east = sin(theta), north = cos(theta))
  const uColEast = Math.sin(theta);
  const uColNorth = Math.cos(theta);

  // Unit vector perpendicular to row (bearing theta + 90 deg: east = cos(theta), north = -sin(theta))
  const uRowEast = Math.cos(theta);
  const uRowNorth = -Math.sin(theta);

  const hw = widthFt / 2;
  const hl = lengthFt / 2;

  const cornersLocal: Array<[number, number]> = [
    [-hw, -hl],
    [hw, -hl],
    [hw, hl],
    [-hw, hl],
  ];

  const ring: LngLatTuple[] = cornersLocal.map(([cw, cl]) => {
    const eastFt = cw * uColEast + cl * uRowEast;
    const northFt = cw * uColNorth + cl * uRowNorth;
    return offsetLngLatByFeet(centerLng, centerLat, eastFt, northFt);
  });

  // Close GeoJSON linear ring
  ring.push(ring[0]);

  return {
    type: "Polygon",
    coordinates: [ring],
  };
}

/**
 * Compute a padded GeoJSON Polygon boundary enclosing a set of plot polygons/centers.
 * Uses the section's dominant plot rotation angle so the section outline aligns cleanly
 * with its rows and shrinks tightly whenever outer plots are removed.
 */
export function computeSectionBoundaryFromPlots(
  plots: Array<{
    lng: number;
    lat: number;
    widthFt?: number;
    lengthFt?: number;
    rotationDeg?: number;
    geometryGeoJson?: string;
  }>,
  padFt = 8
): GeoJsonPolygon {
  if (plots.length === 0) {
    return { type: "Polygon", coordinates: [[]] };
  }

  const originLng = plots[0].lng;
  const originLat = plots[0].lat;

  // Pick the dominant (most common) rotation angle across plots so deleting plot[0] never shifts orientation
  const angleCounts = new Map<number, number>();
  let bearingDeg = plots[0].rotationDeg ?? 0;
  let bestCount = 0;
  for (const p of plots) {
    const rounded = Number((p.rotationDeg ?? 0).toFixed(1));
    const count = (angleCounts.get(rounded) ?? 0) + 1;
    angleCounts.set(rounded, count);
    if (count > bestCount) {
      bestCount = count;
      bearingDeg = rounded;
    }
  }
  const theta = (bearingDeg * Math.PI) / 180;
  const uColEast = Math.sin(theta);
  const uColNorth = Math.cos(theta);
  const uRowEast = Math.cos(theta);
  const uRowNorth = -Math.sin(theta);

  const { metersPerDegLat, metersPerDegLng } = metersPerDegree(originLat);

  let minCol = Infinity;
  let maxCol = -Infinity;
  let minRow = Infinity;
  let maxRow = -Infinity;

  for (const p of plots) {
    let ring: LngLatTuple[] | null = null;
    if (p.geometryGeoJson) {
      try {
        const parsed = JSON.parse(p.geometryGeoJson) as GeoJsonPolygon;
        if (parsed?.type === "Polygon" && parsed.coordinates?.[0]?.length >= 4) {
          ring = parsed.coordinates[0];
        }
      } catch {
        // Fallback below
      }
    }
    if (!ring) {
      ring = createPlotPolygon(
        p.lng,
        p.lat,
        p.widthFt ?? 4.0,
        p.lengthFt ?? 8.5,
        p.rotationDeg ?? bearingDeg
      ).coordinates[0];
    }

    for (const [lng, lat] of ring) {
      const eastFt = (lng - originLng) * metersPerDegLng * METERS_TO_FEET;
      const northFt = (lat - originLat) * metersPerDegLat * METERS_TO_FEET;
      const c = eastFt * uColEast + northFt * uColNorth;
      const r = eastFt * uRowEast + northFt * uRowNorth;
      if (c < minCol) minCol = c;
      if (c > maxCol) maxCol = c;
      if (r < minRow) minRow = r;
      if (r > maxRow) maxRow = r;
    }
  }

  const hullLocal: Array<[number, number]> = [
    [minCol - padFt, minRow - padFt],
    [maxCol + padFt, minRow - padFt],
    [maxCol + padFt, maxRow + padFt],
    [minCol - padFt, maxRow + padFt],
  ];

  const boundaryRing: LngLatTuple[] = hullLocal.map(([cw, cl]) => {
    const eastFt = cw * uColEast + cl * uRowEast;
    const northFt = cw * uColNorth + cl * uRowNorth;
    return offsetLngLatByFeet(originLng, originLat, eastFt, northFt);
  });
  boundaryRing.push(boundaryRing[0]);

  return {
    type: "Polygon",
    coordinates: [boundaryRing],
  };
}

function isConvexPolygon(verts: Array<{ x: number; y: number }>): boolean {
  if (verts.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const c = verts[(i + 2) % verts.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-6) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return sign !== 0;
}

/**
 * Returns true if two GeoJSON Polygon rings share positive overlapping area.
 * Uses exact Separating Axis Theorem for convex polygons (all section rectangles),
 * with a general segment-crossing + interior-point fallback for arbitrary polygons.
 */
export function polygonsOverlap(
  polyA: GeoJsonPolygon | null | undefined,
  polyB: GeoJsonPolygon | null | undefined
): boolean {
  const ringA = polyA?.coordinates?.[0];
  const ringB = polyB?.coordinates?.[0];
  if (!ringA || !ringB || ringA.length < 4 || ringB.length < 4) {
    return false;
  }

  const originLng = ringA[0][0];
  const originLat = ringA[0][1];
  const { metersPerDegLat, metersPerDegLng } = metersPerDegree(originLat);

  const toLocal = (ring: LngLatTuple[]) => {
    const pts = ring.map(([lng, lat]) => ({
      x: (lng - originLng) * metersPerDegLng * METERS_TO_FEET,
      y: (lat - originLat) * metersPerDegLat * METERS_TO_FEET,
    }));
    if (
      pts.length > 3 &&
      Math.hypot(
        pts[0].x - pts[pts.length - 1].x,
        pts[0].y - pts[pts.length - 1].y
      ) < 1e-4
    ) {
      pts.pop();
    }
    return pts;
  };

  const vertsA = toLocal(ringA);
  const vertsB = toLocal(ringB);
  if (vertsA.length < 3 || vertsB.length < 3) return false;

  const eps = 1e-3; // 0.001 ft tolerance so edge-touching polygons do not false-positive

  if (isConvexPolygon(vertsA) && isConvexPolygon(vertsB)) {
    for (const poly of [vertsA, vertsB]) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const edgeX = b.x - a.x;
        const edgeY = b.y - a.y;
        const len = Math.hypot(edgeX, edgeY);
        if (len < 1e-6) continue;
        const nx = -edgeY / len;
        const ny = edgeX / len;

        let minA = Infinity;
        let maxA = -Infinity;
        for (const v of vertsA) {
          const p = v.x * nx + v.y * ny;
          if (p < minA) minA = p;
          if (p > maxA) maxA = p;
        }

        let minB = Infinity;
        let maxB = -Infinity;
        for (const v of vertsB) {
          const p = v.x * nx + v.y * ny;
          if (p < minB) minB = p;
          if (p > maxB) maxB = p;
        }

        if (maxA <= minB + eps || maxB <= minA + eps) {
          return false;
        }
      }
    }
    return true;
  }

  // General polygon fallback
  for (let i = 0; i < vertsA.length; i++) {
    const a0 = vertsA[i];
    const a1 = vertsA[(i + 1) % vertsA.length];
    for (let j = 0; j < vertsB.length; j++) {
      const b0 = vertsB[j];
      const b1 = vertsB[(j + 1) % vertsB.length];
      if (segmentsIntersect(a0, a1, b0, b1)) return true;
    }
  }
  const centroidA = vertsA.reduce(
    (acc, v) => ({ x: acc.x + v.x / vertsA.length, y: acc.y + v.y / vertsA.length }),
    { x: 0, y: 0 }
  );
  const centroidB = vertsB.reduce(
    (acc, v) => ({ x: acc.x + v.x / vertsB.length, y: acc.y + v.y / vertsB.length }),
    { x: 0, y: 0 }
  );
  return (
    pointInPolygon(centroidA, vertsB) ||
    pointInPolygon(centroidB, vertsA) ||
    vertsA.some((v) => pointInPolygon(v, vertsB)) ||
    vertsB.some((v) => pointInPolygon(v, vertsA))
  );
}

/**
 * Find the first existing section whose map boundary overlaps `candidateBoundary`.
 */
export function findOverlappingSection<
  T extends { id: string; name: string; code: string; boundaryGeoJson: string }
>(
  candidateBoundary: GeoJsonPolygon,
  otherSections: T[]
): T | null {
  for (const sec of otherSections) {
    if (!sec.boundaryGeoJson) continue;
    try {
      const otherPoly = JSON.parse(sec.boundaryGeoJson) as GeoJsonPolygon;
      if (polygonsOverlap(candidateBoundary, otherPoly)) {
        return sec;
      }
    } catch {
      // Ignore malformed section geometry
    }
  }
  return null;
}

/**
 * Find the first existing plot whose polygon overlaps `candidatePoly`.
 */
export function findOverlappingPlot<
  T extends {
    id: string;
    plotNumber: string;
    lat?: number;
    lng?: number;
    geometryGeoJson: string;
  }
>(
  candidatePoly: GeoJsonPolygon,
  otherPlots: T[],
  candidateCenter?: { lng: number; lat: number }
): T | null {
  for (const plot of otherPlots) {
    if (!plot.geometryGeoJson) continue;
    if (
      candidateCenter &&
      typeof plot.lat === "number" &&
      typeof plot.lng === "number" &&
      (Math.abs(plot.lat - candidateCenter.lat) > 0.0005 ||
        Math.abs(plot.lng - candidateCenter.lng) > 0.0005)
    ) {
      continue;
    }
    try {
      const otherPoly = JSON.parse(plot.geometryGeoJson) as GeoJsonPolygon;
      if (polygonsOverlap(candidatePoly, otherPoly)) {
        return plot;
      }
    } catch {
      // Ignore malformed plot geometry
    }
  }
  return null;
}

/**
 * Batch-generate an angled grid of rows, lots, and numbered cemetery plots,
 * plus a padded section boundary polygon enclosing the generated block.
 */
export function generatePlotGrid(params: GridGeneratorParams): {
  plots: GeneratedPlotCandidate[];
  boundary: GeoJsonPolygon;
} {
  const rows = Math.max(1, Math.min(60, Math.floor(params.rows)));
  const cols = Math.max(1, Math.min(120, Math.floor(params.cols)));
  const theta = (params.bearingDeg * Math.PI) / 180;

  const uColEast = Math.sin(theta);
  const uColNorth = Math.cos(theta);
  const uRowEast = Math.cos(theta);
  const uRowNorth = -Math.sin(theta);

  const cleanCode = (params.sectionCode || "SEC")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-");

  const plots: GeneratedPlotCandidate[] = [];

  for (let r = 0; r < rows; r++) {
    const rowNum = params.rowStartNumber + r;
    const rowLabel =
      params.rowLabelStyle === "ALPHA"
        ? indexToAlphaLabel(rowNum)
        : String(rowNum);

    const distRowFt =
      params.lengthFt / 2 + r * (params.lengthFt + params.rowGapFt);

    for (let c = 0; c < cols; c++) {
      const distColFt =
        params.widthFt / 2 + c * (params.widthFt + params.colGapFt);

      const eastFt = distColFt * uColEast + distRowFt * uRowEast;
      const northFt = distColFt * uColNorth + distRowFt * uRowNorth;

      const [lng, lat] = offsetLngLatByFeet(
        params.originLng,
        params.originLat,
        eastFt,
        northFt
      );

      const logicalColOffset =
        params.numberingDirection === "SERPENTINE" && r % 2 === 1
          ? cols - 1 - c
          : c;

      const seqNum = params.plotStartNumber + logicalColOffset;
      let lotNumber: string | null = null;
      let graveNumber: string;
      let plotNumber: string;

      if (params.plotsPerLot && params.plotsPerLot >= 2) {
        const lotIdx = Math.floor(logicalColOffset / params.plotsPerLot);
        const graveIdx = (logicalColOffset % params.plotsPerLot) + 1;
        lotNumber = String(params.lotStartNumber + lotIdx);
        graveNumber = String(graveIdx);
        plotNumber = `${cleanCode}-${rowLabel}-${lotNumber}-${graveNumber}`;
      } else {
        graveNumber = String(seqNum).padStart(2, "0");
        plotNumber = `${cleanCode}-${rowLabel}-${graveNumber}`;
      }

      const geometry = createPlotPolygon(
        lng,
        lat,
        params.widthFt,
        params.lengthFt,
        params.bearingDeg
      );

      plots.push({
        plotNumber,
        rowLabel,
        lotNumber,
        graveNumber,
        rowIndex: r,
        colIndex: c,
        lat,
        lng,
        widthFt: params.widthFt,
        lengthFt: params.lengthFt,
        rotationDeg: params.bearingDeg,
        plotType: params.plotType,
        status: params.defaultStatus,
        price: params.defaultPrice,
        capacity: params.capacity,
        geometry,
      });
    }
  }

  // Build padded section boundary around the entire grid
  const totalWidthFt = cols * params.widthFt + Math.max(0, cols - 1) * params.colGapFt;
  const totalLengthFt = rows * params.lengthFt + Math.max(0, rows - 1) * params.rowGapFt;
  const padFt = 8;

  const hullLocal: Array<[number, number]> = [
    [-padFt, -padFt],
    [totalWidthFt + padFt, -padFt],
    [totalWidthFt + padFt, totalLengthFt + padFt],
    [-padFt, totalLengthFt + padFt],
  ];

  const boundaryRing: LngLatTuple[] = hullLocal.map(([cw, cl]) => {
    const eastFt = cw * uColEast + cl * uRowEast;
    const northFt = cw * uColNorth + cl * uRowNorth;
    return offsetLngLatByFeet(params.originLng, params.originLat, eastFt, northFt);
  });
  boundaryRing.push(boundaryRing[0]);

  return {
    plots,
    boundary: {
      type: "Polygon",
      coordinates: [boundaryRing],
    },
  };
}

/**
 * Compute compass bearing (0..360 deg) and distance in feet from Point A to Point B.
 */
export function measureBaseline(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number
): { bearingDeg: number; distanceFt: number; distanceMeters: number } {
  const { metersPerDegLat, metersPerDegLng } = metersPerDegree(
    (fromLat + toLat) / 2
  );
  const dEastMeters = (toLng - fromLng) * metersPerDegLng;
  const dNorthMeters = (toLat - fromLat) * metersPerDegLat;
  const distanceMeters = Math.hypot(dEastMeters, dNorthMeters);
  const distanceFt = distanceMeters * METERS_TO_FEET;
  let bearingDeg = (Math.atan2(dEastMeters, dNorthMeters) * 180) / Math.PI;
  if (bearingDeg < 0) bearingDeg += 360;
  return {
    bearingDeg: Number(bearingDeg.toFixed(1)),
    distanceFt: Number(distanceFt.toFixed(1)),
    distanceMeters: Number(distanceMeters.toFixed(2)),
  };
}

export function bearingToCardinal(bearingDeg: number): string {
  const dirs = [
    "N",
    "NNE",
    "NE",
    "ENE",
    "E",
    "ESE",
    "SE",
    "SSE",
    "S",
    "SSW",
    "SW",
    "WSW",
    "W",
    "WNW",
    "NW",
    "NNW",
  ];
  const idx = Math.round((((bearingDeg % 360) + 360) % 360) / 22.5) % 16;
  return dirs[idx];
}

export interface CemeteryEntrance {
  id: string;
  name: string;
  shortLabel: string;
  lng: number;
  lat: number;
  laneLat: number;
  driveWestLng?: number;
}

/**
 * Default sample driveway entrances for the generic demo cemetery layout.
 */
export const DEFAULT_DEMO_ENTRANCES: CemeteryEntrance[] = [
  {
    id: "north",
    name: "North Gate",
    shortLabel: "North Gate",
    lng: -98.5788,
    lat: 39.82866,
    laneLat: 39.82866,
    driveWestLng: -98.5802,
  },
  {
    id: "main",
    name: "Main Entrance Gate",
    shortLabel: "Main Gate",
    lng: -98.5788,
    lat: 39.8283,
    laneLat: 39.8283,
    driveWestLng: -98.5802,
  },
  {
    id: "south",
    name: "South Gate",
    shortLabel: "South Gate",
    lng: -98.5788,
    lat: 39.82795,
    laneLat: 39.82795,
    driveWestLng: -98.5802,
  },
];

export function resolveCemeteryEntrances(cemetery: {
  centerLat: number;
  centerLng: number;
  entranceLat: number;
  entranceLng: number;
  entranceLabel?: string | null;
  entrancesJson?: string | null;
}): CemeteryEntrance[] {
  if (cemetery.entrancesJson) {
    try {
      const parsed = JSON.parse(cemetery.entrancesJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const valid: CemeteryEntrance[] = [];
        parsed.forEach((item, idx) => {
          if (
            item &&
            typeof item.lat === "number" &&
            typeof item.lng === "number" &&
            Number.isFinite(item.lat) &&
            Number.isFinite(item.lng)
          ) {
            const name =
              typeof item.name === "string" && item.name.trim().length > 0
                ? item.name.trim()
                : `Entrance ${idx + 1}`;
            const shortLabel =
              typeof item.shortLabel === "string" &&
              item.shortLabel.trim().length > 0
                ? item.shortLabel.trim()
                : name;
            valid.push({
              id:
                typeof item.id === "string" && item.id.trim().length > 0
                  ? item.id.trim()
                  : `ent-${idx + 1}`,
              name,
              shortLabel,
              lat: item.lat,
              lng: item.lng,
              laneLat:
                typeof item.laneLat === "number" &&
                Number.isFinite(item.laneLat)
                  ? item.laneLat
                  : item.lat,
              ...(typeof item.driveWestLng === "number" &&
              Number.isFinite(item.driveWestLng)
                ? { driveWestLng: item.driveWestLng }
                : {}),
            });
          }
        });
        if (valid.length > 0) {
          return valid;
        }
      }
    } catch {
      // Fallback below if JSON is malformed
    }
  }

  const label = cemetery.entranceLabel?.trim() || "Main Entrance";
  return [
    {
      id: "main",
      name: label,
      shortLabel: label,
      lng: cemetery.entranceLng,
      lat: cemetery.entranceLat,
      laneLat: cemetery.entranceLat,
    },
  ];
}

export function getConfiguredResetBounds(cemetery: {
  boundsSwLat?: number | null;
  boundsSwLng?: number | null;
  boundsNeLat?: number | null;
  boundsNeLng?: number | null;
}): { swLat: number; swLng: number; neLat: number; neLng: number } | null {
  if (
    typeof cemetery.boundsSwLat === "number" &&
    typeof cemetery.boundsSwLng === "number" &&
    typeof cemetery.boundsNeLat === "number" &&
    typeof cemetery.boundsNeLng === "number" &&
    Number.isFinite(cemetery.boundsSwLat) &&
    Number.isFinite(cemetery.boundsSwLng) &&
    Number.isFinite(cemetery.boundsNeLat) &&
    Number.isFinite(cemetery.boundsNeLng) &&
    cemetery.boundsNeLat > cemetery.boundsSwLat &&
    cemetery.boundsNeLng > cemetery.boundsSwLng
  ) {
    return {
      swLat: cemetery.boundsSwLat,
      swLng: cemetery.boundsSwLng,
      neLat: cemetery.boundsNeLat,
      neLng: cemetery.boundsNeLng,
    };
  }
  return null;
}

export interface WalkingRoutePlotInfo {
  id?: string;
  sectionId?: string;
  plotNumber?: string;
  rowLabel?: string;
  lng: number;
  lat: number;
  widthFt?: number;
  lengthFt?: number;
  rotationDeg?: number;
  geometryGeoJson?: string;
}

export interface WalkingRouteOptions {
  targetPlot?: WalkingRoutePlotInfo;
  allPlots?: WalkingRoutePlotInfo[];
  entrances?: CemeteryEntrance[];
}

interface Vec2 {
  x: number;
  y: number;
}

interface PlotObstacle {
  id: string;
  sectionId: string;
  rowLabel: string;
  vertices: Vec2[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  rotationDeg: number;
}

function vecDist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function vecDot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

function vecCross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

function pointToSegmentDistSq(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const px = p.x - a.x;
    const py = p.y - a.y;
    return px * px + py * py;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const ex = p.x - projX;
  const ey = p.y - projY;
  return ex * ex + ey * ey;
}

function orient2d(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Vec2, b: Vec2, p: Vec2, eps = 1e-7): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - eps &&
    p.x <= Math.max(a.x, b.x) + eps &&
    p.y >= Math.min(a.y, b.y) - eps &&
    p.y <= Math.max(a.y, b.y) + eps
  );
}

function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const eps = 1e-7;
  const o1 = orient2d(a, b, c);
  const o2 = orient2d(a, b, d);
  const o3 = orient2d(c, d, a);
  const o4 = orient2d(c, d, b);

  if (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  ) {
    return true;
  }

  if (Math.abs(o1) <= eps && onSegment(a, b, c)) return true;
  if (Math.abs(o2) <= eps && onSegment(a, b, d)) return true;
  if (Math.abs(o3) <= eps && onSegment(c, d, a)) return true;
  if (Math.abs(o4) <= eps && onSegment(c, d, b)) return true;

  return false;
}

function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const vi = poly[i];
    const vj = poly[j];
    const intersects =
      vi.y > p.y !== vj.y > p.y &&
      p.x < ((vj.x - vi.x) * (p.y - vi.y)) / (vj.y - vi.y) + vi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function segmentClearsObstacle(
  a: Vec2,
  b: Vec2,
  obs: PlotObstacle,
  padFt: number
): boolean {
  const segMinX = Math.min(a.x, b.x) - padFt;
  const segMaxX = Math.max(a.x, b.x) + padFt;
  const segMinY = Math.min(a.y, b.y) - padFt;
  const segMaxY = Math.max(a.y, b.y) + padFt;

  if (
    segMaxX < obs.minX ||
    segMinX > obs.maxX ||
    segMaxY < obs.minY ||
    segMinY > obs.maxY
  ) {
    return true;
  }

  const poly = obs.vertices;
  if (poly.length < 3) return true;

  if (pointInPolygon(a, poly) || pointInPolygon(b, poly)) {
    return false;
  }

  const padSq = padFt > 0 ? padFt * padFt : 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const v0 = poly[j];
    const v1 = poly[i];
    if (segmentsIntersect(a, b, v0, v1)) {
      return false;
    }
    if (padSq > 0) {
      if (
        pointToSegmentDistSq(a, v0, v1) < padSq ||
        pointToSegmentDistSq(b, v0, v1) < padSq ||
        pointToSegmentDistSq(v0, a, b) < padSq ||
        pointToSegmentDistSq(v1, a, b) < padSq
      ) {
        return false;
      }
    }
  }

  return true;
}

function segmentClearsAll(
  a: Vec2,
  b: Vec2,
  obstacles: PlotObstacle[],
  padFt: number
): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    if (!segmentClearsObstacle(a, b, obstacles[i], padFt)) {
      return false;
    }
  }
  return true;
}

function simplifyLocalPath(points: Vec2[]): Vec2[] {
  const deduped: Vec2[] = [];
  for (const pt of points) {
    if (
      deduped.length === 0 ||
      vecDist(deduped[deduped.length - 1], pt) > 0.35
    ) {
      deduped.push(pt);
    }
  }
  if (deduped.length <= 2) return deduped;

  // Remove collinear intermediate vertices
  const result: Vec2[] = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i++) {
    const prev = result[result.length - 1];
    const curr = deduped[i];
    const next = deduped[i + 1];
    const v1 = { x: curr.x - prev.x, y: curr.y - prev.y };
    const v2 = { x: next.x - curr.x, y: next.y - curr.y };
    const len1 = Math.hypot(v1.x, v1.y);
    const len2 = Math.hypot(v2.x, v2.y);
    if (len1 > 1e-6 && len2 > 1e-6) {
      const sinAngle = Math.abs(vecCross(v1, v2)) / (len1 * len2);
      const dot = vecDot(v1, v2);
      if (sinAngle < 0.015 && dot > 0) {
        continue;
      }
    }
    result.push(curr);
  }
  result.push(deduped[deduped.length - 1]);
  return result;
}

function pathLengthFt(points: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += vecDist(points[i - 1], points[i]);
  }
  return total;
}

function cardinalWordFromDelta(dx: number, dy: number): string {
  let deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const idx = Math.round(deg / 45) % 8;
  const words = [
    "North",
    "Northeast",
    "East",
    "Southeast",
    "South",
    "Southwest",
    "West",
    "Northwest",
  ];
  return words[idx];
}

function buildRouteWithVisibilityGraph(
  entPt: Vec2,
  driveY: number,
  driveWestX: number,
  driveEastX: number,
  frontPt: Vec2,
  obstacles: PlotObstacle[],
  padFt: number
): Vec2[] | null {
  const clampX = (x: number) => Math.max(driveWestX, Math.min(driveEastX, x));

  // Limit search to obstacles near the corridor between drive and frontPt
  const searchMinX = Math.min(entPt.x, driveWestX, frontPt.x) - 35;
  const searchMaxX = Math.max(entPt.x, driveEastX, frontPt.x) + 35;
  const searchMinY = Math.min(entPt.y, driveY, frontPt.y) - 35;
  const searchMaxY = Math.max(entPt.y, driveY, frontPt.y) + 35;

  const relevantObs = obstacles.filter(
    (o) =>
      o.maxX >= searchMinX &&
      o.minX <= searchMaxX &&
      o.maxY >= searchMinY &&
      o.minY <= searchMaxY
  );

  // Group obstacles into row clusters so even 1,000+ plot cemeteries stay tiny & fast
  const clusters = new Map<string, PlotObstacle[]>();
  for (const obs of relevantObs) {
    const key = `${obs.sectionId || "sec"}::${obs.rowLabel || obs.id}`;
    const list = clusters.get(key);
    if (list) list.push(obs);
    else clusters.set(key, [obs]);
  }

  const nodes: Vec2[] = [];
  const driveIndices: number[] = [];

  const addNode = (pt: Vec2, isDrive = false): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (vecDist(nodes[i], pt) < 0.75) {
        if (isDrive && !driveIndices.includes(i)) {
          driveIndices.push(i);
        }
        return i;
      }
    }
    const idx = nodes.length;
    nodes.push(pt);
    if (isDrive) driveIndices.push(idx);
    return idx;
  };

  const startIdx = addNode(entPt, false);
  const goalIdx = addNode(frontPt, false);

  const driveEastPt: Vec2 = { x: driveEastX, y: driveY };
  const driveWestPt: Vec2 = { x: driveWestX, y: driveY };
  addNode(driveEastPt, true);
  addNode(driveWestPt, true);
  addNode({ x: clampX(frontPt.x), y: driveY }, true);

  // Add padded OBB corners around each row cluster
  for (const clusterObs of clusters.values()) {
    const rot = clusterObs[0]?.rotationDeg ?? 0;
    const rad = (rot * Math.PI) / 180;
    const uC = { x: Math.sin(rad), y: Math.cos(rad) };
    const uR = { x: Math.cos(rad), y: -Math.sin(rad) };

    let minC = Infinity;
    let maxC = -Infinity;
    let minR = Infinity;
    let maxR = -Infinity;

    for (const o of clusterObs) {
      for (const v of o.vertices) {
        const c = vecDot(v, uC);
        const r = vecDot(v, uR);
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
    }

    for (const margin of [2.4, 1.1]) {
      const cVals = [minC - margin, maxC + margin];
      const rVals = [minR - margin, maxR + margin];
      for (const cv of cVals) {
        for (const rv of rVals) {
          const corner: Vec2 = {
            x: cv * uC.x + rv * uR.x,
            y: cv * uC.y + rv * uR.y,
          };
          if (segmentClearsAll(corner, corner, relevantObs, padFt)) {
            addNode(corner, false);
            addNode({ x: clampX(corner.x), y: driveY }, true);
          }
        }
      }
    }
  }

  // Cap node count defensively for extreme cases
  if (nodes.length > 180) {
    return null;
  }

  const adj: Array<Array<{ to: number; weight: number }>> = Array.from(
    { length: nodes.length },
    () => []
  );

  // Connect entrance directly to every turn-off point along its gravel drive
  for (const dIdx of driveIndices) {
    const w = vecDist(entPt, nodes[dIdx]) * 0.99;
    adj[startIdx].push({ to: dIdx, weight: w });
    adj[dIdx].push({ to: startIdx, weight: w });
  }

  // Connect off-drive edges that clear all plot polygons
  const driveIndexSet = new Set(driveIndices);
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (i === startIdx || j === startIdx) continue;
      if (driveIndexSet.has(i) && driveIndexSet.has(j)) continue;
      const d = vecDist(nodes[i], nodes[j]);
      if (d <= 1e-6) continue;
      if (segmentClearsAll(nodes[i], nodes[j], relevantObs, padFt)) {
        adj[i].push({ to: j, weight: d });
        adj[j].push({ to: i, weight: d });
      }
    }
  }

  // Dijkstra
  const dist = new Array<number>(nodes.length).fill(Infinity);
  const prev = new Array<number>(nodes.length).fill(-1);
  const visited = new Array<boolean>(nodes.length).fill(false);
  dist[startIdx] = 0;

  for (let iter = 0; iter < nodes.length; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === goalIdx) break;
    visited[u] = true;

    for (const edge of adj[u]) {
      const nd = dist[u] + edge.weight;
      if (nd < dist[edge.to]) {
        dist[edge.to] = nd;
        prev[edge.to] = u;
      }
    }
  }

  if (!Number.isFinite(dist[goalIdx])) {
    return null;
  }

  const rawPath: Vec2[] = [];
  for (let curr = goalIdx; curr !== -1; curr = prev[curr]) {
    rawPath.push(nodes[curr]);
  }
  rawPath.reverse();
  return simplifyLocalPath(rawPath);
}

/**
 * Select the closest configured cemetery entrance to the target plot
 * and build a walking route that stays on driveways and walkways in front of
 * the plots — never routing across or over graves.
 */
export function buildWalkingRoute(
  targetLng: number,
  targetLat: number,
  sectionName?: string,
  rowLabel?: string,
  plotNumber?: string,
  options?: WalkingRouteOptions
): {
  entrance: CemeteryEntrance;
  routeGeoJson: GeoJsonLineString;
  totalDistanceFt: number;
  estimatedMinutes: number;
  headingCardinal: string;
  steps: string[];
} {
  const { metersPerDegLat, metersPerDegLng } = metersPerDegree(targetLat);

  const toLocalFt = (lng: number, lat: number): Vec2 => ({
    x: (lng - targetLng) * metersPerDegLng * METERS_TO_FEET,
    y: (lat - targetLat) * metersPerDegLat * METERS_TO_FEET,
  });

  const fromLocalFt = (pt: Vec2): LngLatTuple => [
    Number((targetLng + (pt.x * FEET_TO_METERS) / metersPerDegLng).toFixed(8)),
    Number((targetLat + (pt.y * FEET_TO_METERS) / metersPerDegLat).toFixed(8)),
  ];

  const extractObstacle = (
    p: WalkingRoutePlotInfo,
    fallbackId: string
  ): PlotObstacle => {
    let ring: LngLatTuple[] | null = null;
    if (p.geometryGeoJson) {
      try {
        const parsed = JSON.parse(p.geometryGeoJson) as GeoJsonPolygon;
        if (parsed?.type === "Polygon" && parsed.coordinates?.[0]?.length >= 4) {
          ring = parsed.coordinates[0];
        }
      } catch {
        // Fallback to rectangular polygon below
      }
    }
    if (!ring) {
      ring = createPlotPolygon(
        p.lng,
        p.lat,
        p.widthFt ?? 4.0,
        p.lengthFt ?? 8.5,
        p.rotationDeg ?? 0
      ).coordinates[0];
    }

    const rawPts = ring.map(([lng, lat]) => toLocalFt(lng, lat));
    if (
      rawPts.length > 3 &&
      vecDist(rawPts[0], rawPts[rawPts.length - 1]) < 1e-4
    ) {
      rawPts.pop();
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const v of rawPts) {
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }

    return {
      id: p.id || p.plotNumber || fallbackId,
      sectionId: p.sectionId || "",
      rowLabel: p.rowLabel || "",
      vertices: rawPts,
      minX,
      maxX,
      minY,
      maxY,
      rotationDeg: p.rotationDeg ?? 0,
    };
  };

  const targetInfo: WalkingRoutePlotInfo = options?.targetPlot || {
    id: "__target__",
    plotNumber,
    rowLabel,
    lng: targetLng,
    lat: targetLat,
    widthFt: 4.0,
    lengthFt: 8.5,
    rotationDeg: 0,
  };

  const sourcePlots = options?.allPlots?.length ? options.allPlots : [targetInfo];
  const obstacles: PlotObstacle[] = sourcePlots.map((p, idx) =>
    extractObstacle(p, `plot-${idx}`)
  );

  // Ensure the target plot itself is always represented as an obstacle
  const targetId = targetInfo.id || targetInfo.plotNumber || "__target__";
  const foundTargetObs = obstacles.find(
    (o) =>
      (targetInfo.id && o.id === targetInfo.id) ||
      (targetInfo.plotNumber && o.id === targetInfo.plotNumber)
  );
  const targetObs: PlotObstacle =
    foundTargetObs ?? extractObstacle(targetInfo, targetId);
  if (!foundTargetObs) {
    obstacles.push(targetObs);
  }

  // Target plot local axes: uCol runs along the row, uRow runs perpendicular (front/back)
  const theta = ((targetInfo.rotationDeg ?? 0) * Math.PI) / 180;
  const uCol: Vec2 = { x: Math.sin(theta), y: Math.cos(theta) };
  const uRow: Vec2 = { x: Math.cos(theta), y: -Math.sin(theta) };

  let minColExt = Infinity;
  let maxColExt = -Infinity;
  let minRowExt = Infinity;
  let maxRowExt = -Infinity;
  for (const v of targetObs.vertices) {
    const c = vecDot(v, uCol);
    const r = vecDot(v, uRow);
    if (c < minColExt) minColExt = c;
    if (c > maxColExt) maxColExt = c;
    if (r < minRowExt) minRowExt = r;
    if (r > maxRowExt) maxRowExt = r;
  }
  const centerCol = (minColExt + maxColExt) / 2;

  const DESIRED_FRONT_OFFSET_FT = 3.0;

  interface FrontCandidate {
    side: 1 | -1;
    frontPt: Vec2;
    rowCoord: number;
    clearanceFt: number;
    minClearGapFt: number;
    isBlocked: boolean;
    padFt: number;
  }

  const frontCandidates: FrontCandidate[] = ([1, -1] as const).map((side) => {
    const edgeSide = side > 0 ? maxRowExt : -minRowExt;
    let minClearGapFt = Infinity;

    for (const obs of obstacles) {
      if (obs === targetObs) continue;

      let pMinCol = Infinity;
      let pMaxCol = -Infinity;
      let pMinSide = Infinity;
      let pMaxSide = -Infinity;

      for (const v of obs.vertices) {
        const c = vecDot(v, uCol);
        const sProj = side * vecDot(v, uRow);
        if (c < pMinCol) pMinCol = c;
        if (c > pMaxCol) pMaxCol = c;
        if (sProj < pMinSide) pMinSide = sProj;
        if (sProj > pMaxSide) pMaxSide = sProj;
      }

      // Only measure neighbors genuinely on side `s` across the walkway (not same-row neighbors)
      if (pMaxCol < minColExt - 25 || pMinCol > maxColExt + 25) continue;
      const pCenterSide = (pMinSide + pMaxSide) / 2;
      if (pCenterSide <= edgeSide) continue;
      if (pMinSide > edgeSide + 40) continue;

      const gap = Math.max(0, pMinSide - edgeSide);
      if (gap < minClearGapFt) {
        minClearGapFt = gap;
      }
    }

    const isBlocked = minClearGapFt < 0.8;
    const clearanceFt =
      minClearGapFt === Infinity
        ? DESIRED_FRONT_OFFSET_FT
        : isBlocked
          ? Math.max(0.45, minClearGapFt / 2)
          : Math.min(minClearGapFt / 2, DESIRED_FRONT_OFFSET_FT);

    const rowCoord =
      side > 0 ? maxRowExt + clearanceFt : minRowExt - clearanceFt;

    const frontPt: Vec2 = {
      x: centerCol * uCol.x + rowCoord * uRow.x,
      y: centerCol * uCol.y + rowCoord * uRow.y,
    };

    const padFt = Math.min(0.35, Math.max(0.05, clearanceFt * 0.45));

    return {
      side,
      frontPt,
      rowCoord,
      clearanceFt,
      minClearGapFt,
      isBlocked,
      padFt,
    };
  });

  // Precompute section/row span along uCol for Strategy B (row-end walkway exits)
  const sameSectionObs = obstacles.filter(
    (o) =>
      targetObs.sectionId
        ? o.sectionId === targetObs.sectionId
        : Math.abs(o.minX - targetObs.minX) < 80 &&
          Math.abs(o.minY - targetObs.minY) < 80
  );
  let sectionMinCol = minColExt;
  let sectionMaxCol = maxColExt;
  for (const obs of sameSectionObs) {
    for (const v of obs.vertices) {
      const c = vecDot(v, uCol);
      if (c < sectionMinCol) sectionMinCol = c;
      if (c > sectionMaxCol) sectionMaxCol = c;
    }
  }

  interface RouteCandidate {
    entrance: CemeteryEntrance;
    points: Vec2[];
    totalFt: number;
    score: number;
  }

  const bestHolder: { route: RouteCandidate | null } = { route: null };

  const registerIfValid = (
    entrance: CemeteryEntrance,
    rawPoints: Vec2[],
    padFt: number,
    penaltyFt = 0
  ) => {
    const simplified = simplifyLocalPath(rawPoints);
    if (simplified.length < 2) return;

    // Check every off-drive segment (everything after the initial gravel-drive segment)
    const firstOffDriveSeg = simplified.length >= 3 ? 1 : 0;
    for (let i = firstOffDriveSeg; i < simplified.length - 1; i++) {
      if (!segmentClearsAll(simplified[i], simplified[i + 1], obstacles, padFt)) {
        return;
      }
    }

    const totalFt = pathLengthFt(simplified);
    const score = totalFt + penaltyFt;
    if (!bestHolder.route || score < bestHolder.route.score) {
      bestHolder.route = {
        entrance,
        points: simplified,
        totalFt,
        score,
      };
    }
  };

  const activeEntrances =
    options?.entrances && options.entrances.length > 0
      ? options.entrances
      : DEFAULT_DEMO_ENTRANCES;

  // Prefer non-blocked walkways first; only try blocked sides if no open walkway works
  const orderedFronts = [
    ...frontCandidates.filter((c) => !c.isBlocked),
    ...frontCandidates.filter((c) => c.isBlocked),
  ];

  const evaluateAllEntrances = (useFallbackGraph: boolean) => {
    for (const front of orderedFronts) {
      // Skip blocked side once we already have a clean open-walkway route
      if (front.isBlocked && bestHolder.route) continue;

      const frontPenalty = front.isBlocked ? 500 : 0;

      for (const ent of activeEntrances) {
        const entPt = toLocalFt(ent.lng, ent.lat);
        const hasGravelDrive = typeof ent.driveWestLng === "number";
        const driveY = hasGravelDrive
          ? toLocalFt(ent.lng, ent.laneLat).y
          : entPt.y;
        const driveEastX = hasGravelDrive
          ? toLocalFt(ent.lng - 0.00003, ent.laneLat).x
          : entPt.x;
        const driveWestX = hasGravelDrive
          ? toLocalFt(ent.driveWestLng as number, ent.laneLat).x
          : entPt.x;
        const clampDriveX = (x: number) =>
          Math.max(
            Math.min(driveWestX, driveEastX),
            Math.min(Math.max(driveWestX, driveEastX), x)
          );

        if (!useFallbackGraph) {
          if (!hasGravelDrive) {
            registerIfValid(
              ent,
              [entPt, front.frontPt],
              front.padFt,
              frontPenalty
            );
            registerIfValid(
              ent,
              [entPt, { x: front.frontPt.x, y: entPt.y }, front.frontPt],
              front.padFt,
              frontPenalty + 0.5
            );
            registerIfValid(
              ent,
              [entPt, { x: entPt.x, y: front.frontPt.y }, front.frontPt],
              front.padFt,
              frontPenalty + 0.5
            );
          }

          // Strategy A1: Follow the row's own walkway axis (uCol) directly from the gravel drive
          if (Math.abs(uCol.y) >= 0.35) {
            const t = (driveY - front.frontPt.y) / uCol.y;
            const rawTurnX = front.frontPt.x + t * uCol.x;
            const clampedTurnX = clampDriveX(rawTurnX);
            const turnPt: Vec2 = { x: clampedTurnX, y: driveY };

            registerIfValid(
              ent,
              [entPt, turnPt, front.frontPt],
              front.padFt,
              frontPenalty
            );

            // If target is beyond the gravel drive turnaround, extend cleanly along driveY first
            if (Math.abs(rawTurnX - clampedTurnX) > 1.0) {
              registerIfValid(
                ent,
                [entPt, turnPt, { x: rawTurnX, y: driveY }, front.frontPt],
                front.padFt,
                frontPenalty + 1
              );
            }
          }

          // Strategy A2: Direct orthogonal approach from gravel drive to front of plot
          const directTurnPt: Vec2 = {
            x: clampDriveX(front.frontPt.x),
            y: driveY,
          };
          registerIfValid(
            ent,
            [entPt, directTurnPt, front.frontPt],
            front.padFt,
            frontPenalty + 0.5
          );

          // Strategy B: Exit along the row's front walkway past either end of the block, then to drive
          const endMarginFt = 3.5;
          const exitCols = [
            sectionMinCol - endMarginFt,
            sectionMaxCol + endMarginFt,
          ];
          for (const exitCol of exitCols) {
            const exitPt: Vec2 = {
              x: exitCol * uCol.x + front.rowCoord * uRow.x,
              y: exitCol * uCol.y + front.rowCoord * uRow.y,
            };
            const turnPt: Vec2 = { x: clampDriveX(exitPt.x), y: driveY };
            registerIfValid(
              ent,
              [entPt, turnPt, exitPt, front.frontPt],
              front.padFt,
              frontPenalty + 1
            );

            if (Math.abs(uRow.y) >= 0.35) {
              const tRow = (driveY - exitPt.y) / uRow.y;
              const rawRowTurnX = exitPt.x + tRow * uRow.x;
              const rowTurnPt: Vec2 = {
                x: clampDriveX(rawRowTurnX),
                y: driveY,
              };
              registerIfValid(
                ent,
                [entPt, rowTurnPt, exitPt, front.frontPt],
                front.padFt,
                frontPenalty + 1
              );
            }
          }
        } else {
          // Strategy C: Visibility graph around blocking row clusters
          const graphPath = buildRouteWithVisibilityGraph(
            entPt,
            driveY,
            Math.min(driveWestX, driveEastX),
            Math.max(driveWestX, driveEastX),
            front.frontPt,
            obstacles,
            front.padFt
          );
          if (graphPath) {
            registerIfValid(ent, graphPath, front.padFt, frontPenalty + 2);
          }
        }
      }
    }
  };

  evaluateAllEntrances(false);
  if (!bestHolder.route) {
    evaluateAllEntrances(true);
  }

  // Ultimate fallback if plot is surrounded by overlapping polygons: still stop in front of the plot
  if (!bestHolder.route) {
    const primaryFront = orderedFronts[0];
    for (const ent of activeEntrances) {
      const entPt = toLocalFt(ent.lng, ent.lat);
      const hasGravelDrive = typeof ent.driveWestLng === "number";
      const pts = hasGravelDrive
        ? (() => {
            const driveY = toLocalFt(ent.lng, ent.laneLat).y;
            const driveEastX = toLocalFt(ent.lng - 0.00003, ent.laneLat).x;
            const driveWestX = toLocalFt(
              ent.driveWestLng as number,
              ent.laneLat
            ).x;
            const turnX = Math.max(
              Math.min(driveWestX, driveEastX),
              Math.min(Math.max(driveWestX, driveEastX), primaryFront.frontPt.x)
            );
            return simplifyLocalPath([
              entPt,
              { x: turnX, y: driveY },
              primaryFront.frontPt,
            ]);
          })()
        : simplifyLocalPath([entPt, primaryFront.frontPt]);
      const totalFt = pathLengthFt(pts);
      if (!bestHolder.route || totalFt < bestHolder.route.score) {
        bestHolder.route = {
          entrance: ent,
          points: pts,
          totalFt,
          score: totalFt,
        };
      }
    }
  }

  const chosen = bestHolder.route!;
  const { entrance, points, totalFt } = chosen;
  const coordinates: LngLatTuple[] = points.map((pt) => fromLocalFt(pt));

  const endCoord = coordinates[coordinates.length - 1];
  const direct = measureBaseline(
    entrance.lng,
    entrance.lat,
    endCoord[0],
    endCoord[1]
  );

  const totalDistanceFt = Math.max(1, Math.round(totalFt));
  const estimatedMinutes = Math.max(1, Math.ceil(totalDistanceFt / 240));
  const headingCardinal = bearingToCardinal(direct.bearingDeg);

  // Build accurate turn-by-turn steps matching the rendered polyline
  const steps: string[] = [];
  if (typeof entrance.driveWestLng !== "number") {
    for (let i = 0; i < points.length - 1; i++) {
      const segVec = {
        x: points[i + 1].x - points[i].x,
        y: points[i + 1].y - points[i].y,
      };
      const segFt = Math.round(vecDist(points[i], points[i + 1]));
      if (segFt < 2) continue;
      const cardinal = cardinalWordFromDelta(segVec.x, segVec.y);
      if (steps.length === 0) {
        steps.push(
          `Start at ${entrance.name} and head ${cardinal} for ${segFt} ft${
            points.length === 2 && sectionName ? ` toward ${sectionName}` : ""
          }.`
        );
      } else {
        const prevVec = {
          x: points[i].x - points[i - 1].x,
          y: points[i].y - points[i - 1].y,
        };
        const turnDir = vecCross(prevVec, segVec) >= 0 ? "left" : "right";
        const isLast = i === points.length - 2;
        steps.push(
          isLast
            ? `Turn ${turnDir} (${cardinal}) into ${
                sectionName || "the section"
              } and walk ${segFt} ft along ${
                rowLabel ? `Row ${rowLabel}` : "the walkway"
              }.`
            : `Turn ${turnDir} (${cardinal}) and continue ${segFt} ft.`
        );
      }
    }
    steps.push(`Arrive in front of Plot ${plotNumber || ""}.`);
  } else {
    const leg1Ft = points.length >= 2 ? vecDist(points[0], points[1]) : 0;
    const offDriveLegs: Array<{ from: Vec2; to: Vec2; distFt: number }> = [];
    for (let i = 1; i < points.length - 1; i++) {
      const d = vecDist(points[i], points[i + 1]);
      if (d >= 1.5) {
        offDriveLegs.push({ from: points[i], to: points[i + 1], distFt: d });
      }
    }

    if (offDriveLegs.length === 0) {
      steps.push(
        `Enter through the ${entrance.name} and continue West along the gravel drive for ${Math.round(leg1Ft)} ft.`
      );
      steps.push(
        `Arrive in front of Plot ${plotNumber || ""}${rowLabel ? ` (Row ${rowLabel})` : ""} alongside the drive.`
      );
    } else if (offDriveLegs.length === 1) {
      const leg = offDriveLegs[0];
      const dy = leg.to.y - leg.from.y;
      const turnSide = dy >= 0 ? "right (North)" : "left (South)";
      steps.push(
        `Enter through the ${entrance.name} and follow the gravel drive West for ${Math.round(leg1Ft)} ft.`
      );
      steps.push(
        `Turn ${turnSide} into ${sectionName || "the section"} and walk ${Math.round(leg.distFt)} ft along the walkway in front of ${rowLabel ? `Row ${rowLabel}` : "the row"}.`
      );
      steps.push(`Arrive in front of Plot ${plotNumber || ""}.`);
    } else {
      steps.push(
        `Enter through the ${entrance.name} and follow the gravel drive West for ${Math.round(leg1Ft)} ft.`
      );
      let prevVec: Vec2 = {
        x: points[1].x - points[0].x,
        y: points[1].y - points[0].y,
      };
      offDriveLegs.forEach((leg, idx) => {
        const currVec: Vec2 = {
          x: leg.to.x - leg.from.x,
          y: leg.to.y - leg.from.y,
        };
        const cross = vecCross(prevVec, currVec);
        const turnDir = cross >= 0 ? "left" : "right";
        const cardinal = cardinalWordFromDelta(currVec.x, currVec.y);
        const isFirst = idx === 0;
        const isLast = idx === offDriveLegs.length - 1;

        if (isFirst) {
          steps.push(
            `Turn ${turnDir} (${cardinal}) into ${sectionName || "the section"} and walk ${Math.round(leg.distFt)} ft.`
          );
        } else if (isLast) {
          steps.push(
            `Turn ${turnDir} (${cardinal}) along the walkway in front of ${rowLabel ? `Row ${rowLabel}` : "the row"} for ${Math.round(leg.distFt)} ft.`
          );
        } else {
          steps.push(
            `Turn ${turnDir} (${cardinal}) and continue ${Math.round(leg.distFt)} ft.`
          );
        }
        prevVec = currVec;
      });
      steps.push(`Arrive in front of Plot ${plotNumber || ""}.`);
    }
  }

  return {
    entrance,
    routeGeoJson: {
      type: "LineString",
      coordinates,
    },
    totalDistanceFt,
    estimatedMinutes,
    headingCardinal,
    steps,
  };
}


export interface GeoBoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * Compute a WGS84 lat/lng bounding box padded by `bufferFt` around one or more points.
 * Used to prefilter candidate plots in SQL before exact polygon overlap tests.
 */
export function computeBoundingBoxDegrees(
  points: Array<{ lat: number; lng: number }>,
  bufferFt = 60
): GeoBoundingBox {
  if (points.length === 0) {
    return { minLat: -90, maxLat: 90, minLng: -180, maxLng: 180 };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const pt of points) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const refLat = (minLat + maxLat) / 2;
  const { metersPerDegLat, metersPerDegLng } = metersPerDegree(refLat);
  const bufferMeters = Math.max(0, bufferFt) * FEET_TO_METERS;
  const dLat = bufferMeters / metersPerDegLat;
  const dLng = bufferMeters / Math.max(1e-6, metersPerDegLng);

  return {
    minLat: minLat - dLat,
    maxLat: maxLat + dLat,
    minLng: minLng - dLng,
    maxLng: maxLng + dLng,
  };
}

/**
 * Compute straight-line distance (in feet) and compass bearing (0-360 deg)
 * between two WGS84 coordinates. Used by live GPS Walk-to-Grave navigation.
 */
export function distanceAndBearingFeet(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number
): { distanceFt: number; bearingDeg: number; cardinal: string } {
  const refLat = (fromLat + toLat) / 2;
  const { metersPerDegLat, metersPerDegLng } = metersPerDegree(refLat);
  const dxMeters = (toLng - fromLng) * metersPerDegLng;
  const dyMeters = (toLat - fromLat) * metersPerDegLat;
  const distMeters = Math.hypot(dxMeters, dyMeters);
  const distanceFt = distMeters * METERS_TO_FEET;

  let bearingDeg = (Math.atan2(dxMeters, dyMeters) * 180) / Math.PI;
  if (bearingDeg < 0) bearingDeg += 360;

  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const cardinal = dirs[Math.round(bearingDeg / 45) % 8];

  return { distanceFt, bearingDeg, cardinal };
}
