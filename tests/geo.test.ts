import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeBoundingBoxDegrees,
  createPlotPolygon,
  distanceAndBearingFeet,
  findOverlappingPlot,
  generatePlotGrid,
  offsetLngLatByFeet,
} from "../src/lib/geo";

describe("geo utilities", () => {
  const originLng = -88.2434;
  const originLat = 40.1164;

  it("creates a closed 5-vertex plot polygon centered near origin", () => {
    const poly = createPlotPolygon(originLng, originLat, 4, 8.5, 0);
    assert.equal(poly.type, "Polygon");
    assert.equal(poly.coordinates[0].length, 5);
    assert.deepEqual(poly.coordinates[0][0], poly.coordinates[0][4]);
  });

  it("detects overlapping plots and allows non-overlapping adjacent plots", () => {
    const p1 = createPlotPolygon(originLng, originLat, 4, 8.5, 0);
    const [adjLng, adjLat] = offsetLngLatByFeet(originLng, originLat, 12, 0);
    const p2 = createPlotPolygon(adjLng, adjLat, 4, 8.5, 0);

    const existing = [
      {
        id: "plot-1",
        plotNumber: "A-1",
        lng: originLng,
        lat: originLat,
        geometryGeoJson: JSON.stringify(p1),
      },
    ];

    const overlapHit = findOverlappingPlot(p1, existing, {
      lng: originLng,
      lat: originLat,
    });
    assert.equal(overlapHit?.plotNumber, "A-1");

    const clearHit = findOverlappingPlot(p2, existing, {
      lng: adjLng,
      lat: adjLat,
    });
    assert.equal(clearHit, null);
  });

  it("computes bounding box with expected foot buffer", () => {
    const bbox = computeBoundingBoxDegrees(
      [{ lat: originLat, lng: originLng }],
      100
    );
    assert.ok(bbox.minLat < originLat && bbox.maxLat > originLat);
    assert.ok(bbox.minLng < originLng && bbox.maxLng > originLng);

    const northEdge = distanceAndBearingFeet(
      originLng,
      originLat,
      originLng,
      bbox.maxLat
    );
    assert.ok(
      Math.abs(northEdge.distanceFt - 100) < 2,
      `Expected ~100 ft buffer, got ${northEdge.distanceFt}`
    );
  });

  it("computes distance and cardinal bearing accurately", () => {
    const [eastLng, eastLat] = offsetLngLatByFeet(originLng, originLat, 50, 0);
    const res = distanceAndBearingFeet(originLng, originLat, eastLng, eastLat);
    assert.ok(Math.abs(res.distanceFt - 50) < 1);
    assert.equal(res.cardinal, "E");
  });

  it("generates a 2x3 plot grid with 6 unique plot numbers", () => {
    const grid = generatePlotGrid({
      originLng,
      originLat,
      bearingDeg: 90,
      rows: 2,
      cols: 3,
      widthFt: 4,
      lengthFt: 8.5,
      colGapFt: 0.5,
      rowGapFt: 4,
      sectionCode: "NORTH",
      rowLabelStyle: "ALPHA",
      rowStartNumber: 1,
      plotStartNumber: 1,
      numberingDirection: "LEFT_TO_RIGHT",
      plotsPerLot: 0,
      lotStartNumber: 1,
      plotType: "STANDARD",
      defaultStatus: "AVAILABLE",
      defaultPrice: 1200,
      capacity: 2,
    });
    assert.equal(grid.plots.length, 6);
    const uniqueNums = new Set(grid.plots.map((p) => p.plotNumber));
    assert.equal(uniqueNums.size, 6);
  });
});
