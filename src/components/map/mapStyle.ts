import type * as maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import type { GeoJsonPolygon, LngLatTuple } from "@/lib/geo";

export const EMPTY_FC = {
  type: "FeatureCollection" as const,
  features: [],
};

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isStyleReady(map: maplibregl.Map | null): map is maplibregl.Map {
  return Boolean(
    map &&
      (map as unknown as { style?: { _loaded?: boolean } }).style?._loaded
  );
}

export function getPolygonCenter(polygonJson: string): LngLatTuple {
  try {
    const parsed = JSON.parse(polygonJson) as GeoJsonPolygon;
    const ring = parsed.coordinates?.[0];
    if (!ring || ring.length < 3) return [0, 0];
    const pts = ring.slice(0, -1);
    const sum = pts.reduce(
      (acc, pt) => [acc[0] + pt[0], acc[1] + pt[1]],
      [0, 0]
    );
    return [sum[0] / pts.length, sum[1] / pts.length];
  } catch {
    return [0, 0];
  }
}

export function buildUnifiedMapStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
    sources: {
      "esri-satellite": {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: "Imagery © Esri",
      },
      "sections-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "sections-labels-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "plots-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "plots-labels-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "preview-boundary-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "preview-plots-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "preview-labels-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "interactive-line-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "move-plot-preview-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "walking-route-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "gate-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "user-gps-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "user-gps-line-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
    },
    layers: [
      {
        id: "satellite-fallback-bg",
        type: "background",
        paint: { "background-color": "#0d1726" },
      },
      {
        id: "basemap-satellite",
        type: "raster",
        source: "esri-satellite",
        paint: {
          "raster-opacity": 1,
          "raster-contrast": 0.06,
          "raster-saturation": 0.05,
        },
      },
      {
        id: "sections-fill",
        type: "fill",
        source: "sections-source",
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0.09,
        },
      },
      {
        id: "sections-outline",
        type: "line",
        source: "sections-source",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2,
          "line-dasharray": [3, 2],
          "line-opacity": 0.85,
        },
      },
      {
        id: "plots-fill",
        type: "fill",
        source: "plots-source",
        paint: {
          "fill-color": [
            "match",
            ["get", "status"],
            "AVAILABLE",
            "#10b981",
            "RESERVED",
            "#f59e0b",
            "OCCUPIED",
            "#3b82f6",
            "MAINTENANCE",
            "#f43f5e",
            "#64748b",
          ],
          "fill-opacity": [
            "case",
            ["boolean", ["get", "selected"], false],
            0.85,
            ["boolean", ["get", "dimmed"], false],
            0.18,
            0.62,
          ],
        },
      },
      {
        id: "plots-outline",
        type: "line",
        source: "plots-source",
        paint: {
          "line-color": [
            "case",
            ["boolean", ["get", "selected"], false],
            "#ffffff",
            ["boolean", ["get", "dimmed"], false],
            "rgba(255,255,255,0.22)",
            "rgba(255,255,255,0.9)",
          ],
          "line-width": [
            "case",
            ["boolean", ["get", "selected"], false],
            3,
            1.5,
          ],
        },
      },
      {
        id: "preview-boundary-line",
        type: "line",
        source: "preview-boundary-source",
        paint: {
          "line-color": [
            "case",
            ["boolean", ["get", "overlapping"], false],
            "#f43f5e",
            "#22d3ee",
          ],
          "line-width": 2.4,
          "line-dasharray": [2, 2],
        },
      },
      {
        id: "preview-plots-fill",
        type: "fill",
        source: "preview-plots-source",
        paint: {
          "fill-color": [
            "case",
            ["boolean", ["get", "overlapping"], false],
            "#f43f5e",
            "#22d3ee",
          ],
          "fill-opacity": 0.38,
        },
      },
      {
        id: "preview-plots-outline",
        type: "line",
        source: "preview-plots-source",
        paint: {
          "line-color": [
            "case",
            ["boolean", ["get", "overlapping"], false],
            "#fda4af",
            "#67e8f9",
          ],
          "line-width": 1.6,
        },
      },
      {
        id: "walking-route-casing",
        type: "line",
        source: "walking-route-source",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#0f172a",
          "line-width": 7,
          "line-opacity": 0.85,
        },
      },
      {
        id: "walking-route-line",
        type: "line",
        source: "walking-route-source",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#38bdf8",
          "line-width": 4,
          "line-dasharray": [1.5, 1.5],
        },
      },
      // Live GPS-to-grave guidance line
      {
        id: "user-gps-line",
        type: "line",
        source: "user-gps-line-source",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": "#60a5fa",
          "line-width": 3,
          "line-dasharray": [1, 2],
          "line-opacity": 0.9,
        },
      },
      // Live GPS user location halo & blue dot
      {
        id: "user-gps-halo",
        type: "circle",
        source: "user-gps-source",
        paint: {
          "circle-radius": 18,
          "circle-color": "#3b82f6",
          "circle-opacity": 0.22,
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#60a5fa",
          "circle-stroke-opacity": 0.5,
        },
      },
      {
        id: "user-gps-dot",
        type: "circle",
        source: "user-gps-source",
        paint: {
          "circle-radius": 7,
          "circle-color": "#2563eb",
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#ffffff",
        },
      },
      {
        id: "move-plot-preview-fill",
        type: "fill",
        source: "move-plot-preview-source",
        paint: {
          "fill-color": [
            "case",
            ["boolean", ["get", "overlapping"], false],
            "#f43f5e",
            "#fbbf24",
          ],
          "fill-opacity": 0.5,
        },
      },
      {
        id: "move-plot-preview-outline",
        type: "line",
        source: "move-plot-preview-source",
        paint: {
          "line-color": [
            "case",
            ["boolean", ["get", "overlapping"], false],
            "#fda4af",
            "#fef08a",
          ],
          "line-width": 2.5,
          "line-dasharray": [2, 1.5],
        },
      },
      {
        id: "interactive-line",
        type: "line",
        source: "interactive-line-source",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": "#fde047",
          "line-width": 3,
          "line-dasharray": [2, 1.5],
        },
      },
      {
        id: "gate-circle",
        type: "circle",
        source: "gate-source",
        paint: {
          "circle-radius": [
            "case",
            ["boolean", ["get", "active"], false],
            8,
            5.5,
          ],
          "circle-color": [
            "case",
            ["boolean", ["get", "active"], false],
            "#38bdf8",
            "#10b981",
          ],
          "circle-stroke-width": 2.2,
          "circle-stroke-color": "#ffffff",
        },
      },
      {
        id: "gate-label",
        type: "symbol",
        source: "gate-source",
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Open Sans Semibold"],
          "text-size": 10.5,
          "text-offset": [-0.9, 0],
          "text-anchor": "right",
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": [
            "case",
            ["boolean", ["get", "active"], false],
            "#bae6fd",
            "#ecfdf5",
          ],
          "text-halo-color": "#0f172a",
          "text-halo-width": 1.8,
        },
      },
      {
        id: "plots-label",
        type: "symbol",
        source: "plots-labels-source",
        minzoom: 19.2,
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Open Sans Semibold"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            19.2,
            9,
            21,
            11.5,
            22,
            13,
          ],
          "text-allow-overlap": false,
          "text-padding": 1,
        },
        paint: {
          "text-color": "#ffffff",
          "text-halo-color": "rgba(15, 23, 42, 0.92)",
          "text-halo-width": 1.5,
          "text-opacity": [
            "case",
            ["boolean", ["get", "dimmed"], false],
            0.22,
            1,
          ],
        },
      },
      {
        id: "preview-plots-label",
        type: "symbol",
        source: "preview-labels-source",
        minzoom: 19.2,
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Open Sans Semibold"],
          "text-size": 10,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#ecfeff",
          "text-halo-color": "#083344",
          "text-halo-width": 1.5,
        },
      },
      {
        id: "sections-label",
        type: "symbol",
        source: "sections-labels-source",
        maxzoom: 21.2,
        layout: {
          "text-field": ["get", "title"],
          "text-font": ["Open Sans Semibold"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            17,
            11,
            19.5,
            13,
          ],
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#f8fafc",
          "text-halo-color": "rgba(15, 23, 42, 0.94)",
          "text-halo-width": 2.2,
        },
      },
    ],
  };
}
