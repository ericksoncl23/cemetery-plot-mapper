"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, StyleSpecification } from "maplibre-gl";
import {
  Compass,
  Eye,
  EyeOff,
  FolderKanban,
  Maximize2,
  MousePointer,
  Move,
  PlusSquare,
  Ruler,
  Search,
} from "lucide-react";
import {
  CemeteryEntrance,
  createPlotPolygon,
  findOverlappingPlot,
  GeneratedPlotCandidate,
  GeoJsonLineString,
  GeoJsonPolygon,
  LngLatTuple,
  measureBaseline,
  offsetLngLatByFeet,
  resolveCemeteryEntrances,
} from "@/lib/geo";
import {
  PLOT_STATUS_META,
  PlotRecord,
  ResetViewBounds,
  SectionRecord,
} from "@/lib/types";

export type MapToolMode =
  | "SELECT"
  | "MOVE_PLOT"
  | "GRID_ORIGIN"
  | "BASELINE_ALIGN"
  | "ADD_SINGLE_PLOT"
  | "MEASURE";

interface CemeteryMapProps {
  centerLat: number;
  centerLng: number;
  defaultZoom: number;
  entranceLat: number;
  entranceLng: number;
  entranceLabel?: string | null;
  resetBounds?: ResetViewBounds | null;
  entrances?: CemeteryEntrance[];
  sections: SectionRecord[];
  plots: PlotRecord[];
  matchedPlotIds?: Set<string> | null;
  selectedPlotId: string | null;
  onSelectPlot: (plotId: string | null) => void;
  toolMode: MapToolMode;
  onChangeToolMode: (mode: MapToolMode) => void;
  previewGrid?: {
    plots: GeneratedPlotCandidate[];
    boundary: GeoJsonPolygon | null;
    origin: LngLatTuple | null;
    hasOverlap?: boolean;
  } | null;
  onPickGridOrigin?: (lng: number, lat: number) => void;
  onDragGridOrigin?: (lng: number, lat: number) => void;
  onCompleteBaseline?: (
    startLng: number,
    startLat: number,
    endLng: number,
    endLat: number,
    bearingDeg: number,
    distanceFt: number
  ) => void;
  onPlaceSinglePlot?: (lng: number, lat: number) => void;
  onMovePlot?: (plotId: string, lng: number, lat: number) => void | Promise<void>;
  walkingRoute?: {
    entrance?: CemeteryEntrance;
    routeGeoJson: GeoJsonLineString;
    targetPlot: PlotRecord;
  } | null;
  flyToTarget?: { lng: number; lat: number; zoom?: number; ts: number } | null;
  rightOverlayPadding?: number;
  readOnlyVisitorMode?: boolean;
  onOpenSections?: () => void;
  isSectionsPanelOpen?: boolean;
  onOpenSearchTools?: () => void;
  activeSinglePlotSectionLabel?: string | null;
}

const EMPTY_FC = {
  type: "FeatureCollection" as const,
  features: [],
};

if (typeof window !== "undefined") {
  maplibregl.setWorkerUrl("/maplibre-gl-worker.js");
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isStyleReady(map: maplibregl.Map | null): map is maplibregl.Map {
  return Boolean(
    map &&
      (map as unknown as { style?: { _loaded?: boolean } }).style?._loaded
  );
}

function getPolygonCenter(polygonJson: string): LngLatTuple {
  try {
    const parsed = JSON.parse(polygonJson) as GeoJsonPolygon;
    const ring = parsed.coordinates?.[0] || [];
    if (ring.length < 3) return [0, 0];
    const pts = ring.slice(0, ring.length - 1);
    const sum = pts.reduce(
      (acc, [lng, lat]) => [acc[0] + lng, acc[1] + lat],
      [0, 0]
    );
    return [sum[0] / pts.length, sum[1] / pts.length];
  } catch {
    return [0, 0];
  }
}

function buildUnifiedMapStyle(): StyleSpecification {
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
    },
    layers: [
      {
        id: "satellite-fallback-bg",
        type: "background",
        paint: {
          "background-color": "#0d1726",
        },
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
      // Section polygon fill & dashed outline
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
      // Plot polygons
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
      // Live batch grid generator preview (cyan when clear, rose when overlapping)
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
      // Walk-to-plot navigation route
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
      // Live move-plot drag preview (amber when clear, rose when overlapping another plot)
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
      // Baseline / ruler interactive line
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
      // Cemetery entrance gate markers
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
      // Plot labels (visible when zoomed in >= 19.2)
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
      // Ghost preview plot labels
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
      // Section header labels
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

export default function CemeteryMap({
  centerLat,
  centerLng,
  defaultZoom,
  entranceLat,
  entranceLng,
  entranceLabel = null,
  resetBounds = null,
  entrances,
  sections,
  plots,
  matchedPlotIds = null,
  selectedPlotId,
  onSelectPlot,
  toolMode,
  onChangeToolMode,
  previewGrid = null,
  onPickGridOrigin,
  onDragGridOrigin,
  onCompleteBaseline,
  onPlaceSinglePlot,
  onMovePlot,
  walkingRoute = null,
  flyToTarget = null,
  rightOverlayPadding = 0,
  readOnlyVisitorMode = false,
  onOpenSections,
  isSectionsPanelOpen = false,
  onOpenSearchTools,
  activeSinglePlotSectionLabel = null,
}: CemeteryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [showPlotOverlay, setShowPlotOverlay] = useState(true);
  const [cursorCoords, setCursorCoords] = useState<LngLatTuple | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(defaultZoom);
  const didInitialFitRef = useRef(false);

  // State for 2-point baseline or ruler measurement
  const [prevToolMode, setPrevToolMode] = useState<MapToolMode>(toolMode);
  const [anchorPointA, setAnchorPointA] = useState<LngLatTuple | null>(null);
  const [measureSummary, setMeasureSummary] = useState<{
    distanceFt: number;
    distanceMeters: number;
    bearingDeg: number;
  } | null>(null);

  const [moveDragDeltaFt, setMoveDragDeltaFt] = useState<number | null>(null);

  if (prevToolMode !== toolMode) {
    setPrevToolMode(toolMode);
    setAnchorPointA(null);
    setMoveDragDeltaFt(null);
    if (toolMode !== "MEASURE") {
      setMeasureSummary(null);
    }
  }

  const selectedPlot = useMemo(
    () => (selectedPlotId ? plots.find((p) => p.id === selectedPlotId) || null : null),
    [plots, selectedPlotId]
  );

  // Keep latest callbacks/modes in refs for MapLibre event listeners
  const toolModeRef = useRef(toolMode);
  const anchorARef = useRef<LngLatTuple | null>(anchorPointA);
  const selectedPlotRef = useRef<PlotRecord | null>(selectedPlot);
  const plotsRef = useRef<PlotRecord[]>(plots);
  const previewGridRef = useRef(previewGrid);
  const dragStateRef = useRef<{
    plot: PlotRecord;
    offsetLng: number;
    offsetLat: number;
    currentLng: number;
    currentLat: number;
    moved: boolean;
  } | null>(null);
  const gridDragStateRef = useRef<{
    offsetLng: number;
    offsetLat: number;
    rafId: number | null;
    pendingLng: number;
    pendingLat: number;
  } | null>(null);
  const justFinishedDragRef = useRef(false);
  const callbacksRef = useRef({
    onSelectPlot,
    onChangeToolMode,
    onPickGridOrigin,
    onDragGridOrigin,
    onCompleteBaseline,
    onPlaceSinglePlot,
    onMovePlot,
  });

  useEffect(() => {
    plotsRef.current = plots;
  }, [plots]);

  useEffect(() => {
    previewGridRef.current = previewGrid;
  }, [previewGrid]);

  useEffect(() => {
    selectedPlotRef.current = selectedPlot;
    if (!selectedPlot && toolMode === "MOVE_PLOT") {
      onChangeToolMode("SELECT");
    }
  }, [selectedPlot, toolMode, onChangeToolMode]);

  useEffect(() => {
    toolModeRef.current = toolMode;
    anchorARef.current = null;
    dragStateRef.current = null;
    if (gridDragStateRef.current?.rafId) {
      cancelAnimationFrame(gridDragStateRef.current.rafId);
    }
    gridDragStateRef.current = null;
    const map = mapRef.current;
    if (mapLoaded && isStyleReady(map)) {
      const lineSrc = map.getSource("interactive-line-source") as
        | GeoJSONSource
        | undefined;
      lineSrc?.setData(EMPTY_FC);
      const moveSrc = map.getSource("move-plot-preview-source") as
        | GeoJSONSource
        | undefined;
      moveSrc?.setData(EMPTY_FC);
      if (toolMode === "SELECT") {
        map.getCanvas().style.cursor = "";
      }
    }
  }, [toolMode, mapLoaded]);

  useEffect(() => {
    if (toolMode !== "MOVE_PLOT" && toolMode !== "GRID_ORIGIN") return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        dragStateRef.current = null;
        if (gridDragStateRef.current?.rafId) {
          cancelAnimationFrame(gridDragStateRef.current.rafId);
        }
        gridDragStateRef.current = null;
        setMoveDragDeltaFt(null);
        callbacksRef.current.onChangeToolMode("SELECT");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toolMode]);

  useEffect(() => {
    anchorARef.current = anchorPointA;
  }, [anchorPointA]);

  useEffect(() => {
    callbacksRef.current = {
      onSelectPlot,
      onChangeToolMode,
      onPickGridOrigin,
      onDragGridOrigin,
      onCompleteBaseline,
      onPlaceSinglePlot,
      onMovePlot,
    };
  }, [
    onSelectPlot,
    onChangeToolMode,
    onPickGridOrigin,
    onDragGridOrigin,
    onCompleteBaseline,
    onPlaceSinglePlot,
    onMovePlot,
  ]);

  // Initialize MapLibre instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let disposed = false;

    // Point MapLibre v6 to static worker served from /public so Turbopack chunk URLs never 404
    maplibregl.setWorkerUrl("/maplibre-gl-worker.js");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildUnifiedMapStyle(),
      center: [centerLng, centerLat],
      zoom: defaultZoom,
      maxZoom: 22.5,
      minZoom: 14,
      pitchWithRotate: true,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.NavigationControl({ visualizePitch: true }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 120, unit: "imperial" }),
      "bottom-left"
    );
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right"
    );

    const hoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 10,
    });
    popupRef.current = hoverPopup;

    const markReady = () => {
      if (!disposed && isStyleReady(map)) {
        setMapLoaded(true);
      }
    };

    map.on("style.load", markReady);
    map.on("load", markReady);

    map.on("zoom", () => {
      setZoomLevel(Number(map.getZoom().toFixed(1)));
    });

    const isPointInsidePreviewGrid = (
      point: maplibregl.Point,
      lngLat: maplibregl.LngLat
    ): boolean => {
      const pg = previewGridRef.current;
      if (!pg || !pg.origin || pg.plots.length === 0) return false;
      if (map.getLayer("preview-plots-fill")) {
        const hitPreview = map.queryRenderedFeatures(point, {
          layers: ["preview-plots-fill"],
        });
        if (hitPreview.length > 0) return true;
      }
      // Also allow grabbing in the grass aisles inside the preview section envelope
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      const ring = pg.boundary?.coordinates?.[0];
      if (ring && ring.length >= 4) {
        for (const [x, y] of ring) {
          if (x < minLng) minLng = x;
          if (x > maxLng) maxLng = x;
          if (y < minLat) minLat = y;
          if (y > maxLat) maxLat = y;
        }
      } else {
        for (const p of pg.plots) {
          for (const [x, y] of p.geometry.coordinates[0]) {
            if (x < minLng) minLng = x;
            if (x > maxLng) maxLng = x;
            if (y < minLat) minLat = y;
            if (y > maxLat) maxLat = y;
          }
        }
      }
      return (
        lngLat.lng >= minLng &&
        lngLat.lng <= maxLng &&
        lngLat.lat >= minLat &&
        lngLat.lat <= maxLat
      );
    };

    const finishPlotDrag = () => {
      const gDrag = gridDragStateRef.current;
      if (gDrag) {
        if (gDrag.rafId !== null) {
          cancelAnimationFrame(gDrag.rafId);
        }
        callbacksRef.current.onDragGridOrigin?.(
          Number(gDrag.pendingLng.toFixed(7)),
          Number(gDrag.pendingLat.toFixed(7))
        );
        gridDragStateRef.current = null;
        if (isStyleReady(map)) {
          map.getCanvas().style.cursor = "grab";
        }
        justFinishedDragRef.current = true;
        window.setTimeout(() => {
          justFinishedDragRef.current = false;
        }, 120);
        return;
      }

      const drag = dragStateRef.current;
      if (!drag) return;
      dragStateRef.current = null;
      setMoveDragDeltaFt(null);

      if (isStyleReady(map)) {
        const moveSrc = map.getSource("move-plot-preview-source") as
          | GeoJSONSource
          | undefined;
        moveSrc?.setData(EMPTY_FC);
        const lineSrc = map.getSource("interactive-line-source") as
          | GeoJSONSource
          | undefined;
        lineSrc?.setData(EMPTY_FC);
        map.getCanvas().style.cursor = "grab";
      }

      justFinishedDragRef.current = true;
      window.setTimeout(() => {
        justFinishedDragRef.current = false;
      }, 120);

      if (drag.moved) {
        callbacksRef.current.onMovePlot?.(
          drag.plot.id,
          Number(drag.currentLng.toFixed(7)),
          Number(drag.currentLat.toFixed(7))
        );
      }
    };

    map.on("mousedown", (e) => {
      if (e.originalEvent && e.originalEvent.button !== 0) return;
      if (!isStyleReady(map)) return;

      // Click-drag existing Plot Generator preview section in GRID_ORIGIN mode
      if (toolModeRef.current === "GRID_ORIGIN") {
        const pg = previewGridRef.current;
        if (pg?.origin && isPointInsidePreviewGrid(e.point, e.lngLat)) {
          e.preventDefault();
          hoverPopup.remove();
          map.getCanvas().style.cursor = "grabbing";
          gridDragStateRef.current = {
            offsetLng: pg.origin[0] - e.lngLat.lng,
            offsetLat: pg.origin[1] - e.lngLat.lat,
            rafId: null,
            pendingLng: pg.origin[0],
            pendingLat: pg.origin[1],
          };
        }
        return;
      }

      if (toolModeRef.current !== "MOVE_PLOT") return;
      const activePlot = selectedPlotRef.current;
      if (!activePlot || !map.getLayer("plots-fill")) return;

      const hit = map.queryRenderedFeatures(e.point, {
        layers: ["plots-fill"],
      });
      const hitSelected = hit.some(
        (f) => String(f.properties?.id || "") === activePlot.id
      );
      if (!hitSelected) return;

      // Prevent map panning while dragging the selected plot
      e.preventDefault();
      hoverPopup.remove();
      map.getCanvas().style.cursor = "grabbing";
      dragStateRef.current = {
        plot: activePlot,
        offsetLng: activePlot.lng - e.lngLat.lng,
        offsetLat: activePlot.lat - e.lngLat.lat,
        currentLng: activePlot.lng,
        currentLat: activePlot.lat,
        moved: false,
      };
    });

    map.on("mouseup", finishPlotDrag);
    window.addEventListener("mouseup", finishPlotDrag);

    map.on("mousemove", (e) => {
      const lng = Number(e.lngLat.lng.toFixed(6));
      const lat = Number(e.lngLat.lat.toFixed(6));
      setCursorCoords([lng, lat]);

      const mode = toolModeRef.current;
      const ptA = anchorARef.current;

      if (!isStyleReady(map)) return;

      // Live click-drag for moving an active Plot Generator preview section
      if (mode === "GRID_ORIGIN" && previewGridRef.current?.origin) {
        hoverPopup.remove();
        const gDrag = gridDragStateRef.current;
        if (gDrag) {
          gDrag.pendingLng = e.lngLat.lng + gDrag.offsetLng;
          gDrag.pendingLat = e.lngLat.lat + gDrag.offsetLat;
          if (gDrag.rafId === null) {
            gDrag.rafId = requestAnimationFrame(() => {
              const activeDrag = gridDragStateRef.current;
              if (!activeDrag) return;
              activeDrag.rafId = null;
              callbacksRef.current.onDragGridOrigin?.(
                Number(activeDrag.pendingLng.toFixed(7)),
                Number(activeDrag.pendingLat.toFixed(7))
              );
            });
          }
          map.getCanvas().style.cursor = "grabbing";
          return;
        }
        map.getCanvas().style.cursor = isPointInsidePreviewGrid(
          e.point,
          e.lngLat
        )
          ? "grab"
          : "";
        return;
      }

      // Live 60 FPS drag preview for MOVE_PLOT
      if (mode === "MOVE_PLOT") {
        hoverPopup.remove();
        const drag = dragStateRef.current;
        if (drag) {
          const nextLng = e.lngLat.lng + drag.offsetLng;
          const nextLat = e.lngLat.lat + drag.offsetLat;
          drag.currentLng = nextLng;
          drag.currentLat = nextLat;
          const delta = measureBaseline(
            drag.plot.lng,
            drag.plot.lat,
            nextLng,
            nextLat
          );
          if (delta.distanceFt > 0.1) {
            drag.moved = true;
          }
          setMoveDragDeltaFt(delta.distanceFt);

          const poly = createPlotPolygon(
            nextLng,
            nextLat,
            drag.plot.widthFt,
            drag.plot.lengthFt,
            drag.plot.rotationDeg
          );
          const isOverlapping = Boolean(
            findOverlappingPlot(
              poly,
              plotsRef.current.filter((p) => p.id !== drag.plot.id),
              { lng: nextLng, lat: nextLat }
            )
          );
          const moveSrc = map.getSource("move-plot-preview-source") as
            | GeoJSONSource
            | undefined;
          moveSrc?.setData({
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                properties: { overlapping: isOverlapping },
                geometry: poly,
              },
            ],
          });

          const lineSrc = map.getSource("interactive-line-source") as
            | GeoJSONSource
            | undefined;
          lineSrc?.setData({
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: [
                    [drag.plot.lng, drag.plot.lat],
                    [nextLng, nextLat],
                  ],
                },
              },
            ],
          });
          map.getCanvas().style.cursor = "grabbing";
          return;
        }

        const activePlot = selectedPlotRef.current;
        if (activePlot && map.getLayer("plots-fill")) {
          const hit = map.queryRenderedFeatures(e.point, {
            layers: ["plots-fill"],
          });
          const overSelected = hit.some(
            (f) => String(f.properties?.id || "") === activePlot.id
          );
          map.getCanvas().style.cursor = overSelected ? "grab" : "crosshair";
        } else {
          map.getCanvas().style.cursor = "crosshair";
        }
        return;
      }

      // Live rubber-band line for BASELINE_ALIGN and MEASURE
      if ((mode === "BASELINE_ALIGN" || mode === "MEASURE") && ptA) {
        const lineSrc = map.getSource("interactive-line-source") as
          | GeoJSONSource
          | undefined;
        lineSrc?.setData({
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: {},
              geometry: {
                type: "LineString",
                coordinates: [ptA, [lng, lat]],
              },
            },
          ],
        });
        if (mode === "MEASURE") {
          setMeasureSummary(measureBaseline(ptA[0], ptA[1], lng, lat));
        }
      }

      if (mode !== "SELECT") {
        map.getCanvas().style.cursor = "crosshair";
        hoverPopup.remove();
        return;
      }

      if (!map.getLayer("plots-fill")) return;

      const features = map.queryRenderedFeatures(e.point, {
        layers: ["plots-fill"],
      });

      if (features.length > 0) {
        map.getCanvas().style.cursor = "pointer";
        const props = features[0].properties || {};
        const statusMeta =
          PLOT_STATUS_META[
            (props.status as keyof typeof PLOT_STATUS_META) || "AVAILABLE"
          ] || PLOT_STATUS_META.AVAILABLE;

        const occupantHtml = props.decedents
          ? `<div style="margin-top:4px;font-weight:600;color:#e2e8f0;font-size:12px;">${escapeHtml(props.decedents)}${props.hasVeteran === "true" || props.hasVeteran === true ? " ★" : ""}</div>`
          : `<div style="margin-top:4px;color:#94a3b8;font-size:11px;">$${Number(props.price || 0).toLocaleString()} • ${escapeHtml(props.plotType)}</div>`;

        hoverPopup
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="min-width:155px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span style="font-weight:700;font-size:12.5px;color:#f8fafc;">${escapeHtml(props.plotNumber)}</span>
                <span style="font-size:10px;padding:1px 6px;border-radius:999px;background:${statusMeta.fill}28;color:${statusMeta.fill};border:1px solid ${statusMeta.fill}66;font-weight:600;">
                  ${escapeHtml(statusMeta.label)}
                </span>
              </div>
              <div style="font-size:11px;color:#94a3b8;margin-top:2px;">${escapeHtml(props.sectionName)} • Row ${escapeHtml(props.rowLabel)}</div>
              ${occupantHtml}
            </div>`
          )
          .addTo(map);
      } else {
        map.getCanvas().style.cursor = "";
        hoverPopup.remove();
      }
    });

    map.on("mouseleave", "plots-fill", () => {
      hoverPopup.remove();
    });

    map.on("click", (e) => {
      const mode = toolModeRef.current;
      const lng = Number(e.lngLat.lng.toFixed(7));
      const lat = Number(e.lngLat.lat.toFixed(7));

      if (mode === "MOVE_PLOT") {
        if (justFinishedDragRef.current) return;
        const activePlot = selectedPlotRef.current;
        if (activePlot) {
          callbacksRef.current.onMovePlot?.(activePlot.id, lng, lat);
        }
        return;
      }

      if (mode === "GRID_ORIGIN") {
        // When a preview section already exists, reposition via click-and-drag instead of click-to-jump
        if (previewGridRef.current?.origin) {
          return;
        }
        callbacksRef.current.onPickGridOrigin?.(lng, lat);
        return;
      }

      if (mode === "ADD_SINGLE_PLOT") {
        callbacksRef.current.onPlaceSinglePlot?.(lng, lat);
        return;
      }

      if (mode === "BASELINE_ALIGN" || mode === "MEASURE") {
        const currentA = anchorARef.current;
        if (!currentA) {
          setAnchorPointA([lng, lat]);
          anchorARef.current = [lng, lat];
        } else {
          const stats = measureBaseline(currentA[0], currentA[1], lng, lat);
          if (mode === "BASELINE_ALIGN") {
            callbacksRef.current.onCompleteBaseline?.(
              currentA[0],
              currentA[1],
              lng,
              lat,
              stats.bearingDeg,
              stats.distanceFt
            );
          } else {
            setMeasureSummary(stats);
          }
          setAnchorPointA(null);
          anchorARef.current = null;
        }
        return;
      }

      // Default SELECT mode
      if (!isStyleReady(map) || !map.getLayer("plots-fill")) return;
      const hit = map.queryRenderedFeatures(e.point, {
        layers: ["plots-fill"],
      });
      if (hit.length > 0 && hit[0].properties?.id) {
        callbacksRef.current.onSelectPlot(String(hit[0].properties.id));
      } else {
        callbacksRef.current.onSelectPlot(null);
      }
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      if (!disposed) {
        map.resize();
      }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      disposed = true;
      didInitialFitRef.current = false;
      window.removeEventListener("mouseup", finishPlotDrag);
      resizeObserver.disconnect();
      setMapLoaded(false);
      hoverPopup.remove();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build GeoJSON data for sections & plots
  const { sectionsFC, sectionLabelsFC, plotsFC, plotLabelsFC, gateFC } =
    useMemo(() => {
      const validSections = sections
        .map((s) => {
          try {
            const parsed = JSON.parse(s.boundaryGeoJson) as GeoJsonPolygon;
            if (
              parsed?.type === "Polygon" &&
              Array.isArray(parsed.coordinates?.[0]) &&
              parsed.coordinates[0].length >= 4
            ) {
              return { section: s, geometry: parsed };
            }
          } catch {
            // Ignore empty or malformed section boundaries until plots are added
          }
          return null;
        })
        .filter(
          (item): item is { section: SectionRecord; geometry: GeoJsonPolygon } =>
            item !== null
        );

      const secFeatures = validSections.map(({ section: s, geometry }) => ({
        type: "Feature" as const,
        properties: {
          id: s.id,
          name: s.name,
          code: s.code,
          color: s.color,
        },
        geometry,
      }));

      const secLabelFeatures = validSections.map(({ section: s }) => {
        const center = getPolygonCenter(s.boundaryGeoJson);
        return {
          type: "Feature" as const,
          properties: {
            title: `${s.code} • ${s.name}`,
          },
          geometry: {
            type: "Point" as const,
            coordinates: center,
          },
        };
      });

      const plotFeatures = plots.map((p) => {
        const dimmed = matchedPlotIds ? !matchedPlotIds.has(p.id) : false;
        const selected = p.id === selectedPlotId;
        const decedents = p.interments
          .map((i) => `${i.firstName} ${i.lastName}`)
          .join(", ");
        const hasVeteran = p.interments.some((i) => i.isVeteran);

        return {
          type: "Feature" as const,
          properties: {
            id: p.id,
            plotNumber: p.plotNumber,
            sectionName: p.section?.name || "",
            rowLabel: p.rowLabel,
            status: p.status,
            plotType: p.plotType,
            price: p.price,
            decedents,
            hasVeteran,
            dimmed,
            selected,
          },
          geometry: JSON.parse(p.geometryGeoJson) as GeoJsonPolygon,
        };
      });

      const labelFeatures = plots.map((p) => {
        const dimmed = matchedPlotIds ? !matchedPlotIds.has(p.id) : false;
        const shortCode = p.lotNumber
          ? `${p.rowLabel}-${p.lotNumber}-${p.graveNumber}`
          : `${p.rowLabel}-${p.graveNumber}`;
        const surname = p.interments[0]?.lastName;
        const vetStar = p.interments.some((i) => i.isVeteran) ? " ★" : "";
        const label = surname ? `${shortCode}\n${surname}${vetStar}` : shortCode;

        return {
          type: "Feature" as const,
          properties: {
            label,
            dimmed,
          },
          geometry: {
            type: "Point" as const,
            coordinates: [p.lng, p.lat],
          },
        };
      });

      const effectiveEntrances =
        entrances && entrances.length > 0
          ? entrances
          : resolveCemeteryEntrances({
              centerLat,
              centerLng,
              entranceLat,
              entranceLng,
              entranceLabel,
            });
      const activeEntranceId = walkingRoute?.entrance?.id || null;
      const gateFeature = {
        type: "FeatureCollection" as const,
        features: effectiveEntrances.map((ent) => ({
          type: "Feature" as const,
          properties: {
            id: ent.id,
            label: ent.shortLabel,
            active: ent.id === activeEntranceId,
          },
          geometry: {
            type: "Point" as const,
            coordinates: [ent.lng, ent.lat] as LngLatTuple,
          },
        })),
      };

      return {
        sectionsFC: { type: "FeatureCollection" as const, features: secFeatures },
        sectionLabelsFC: {
          type: "FeatureCollection" as const,
          features: secLabelFeatures,
        },
        plotsFC: { type: "FeatureCollection" as const, features: plotFeatures },
        plotLabelsFC: {
          type: "FeatureCollection" as const,
          features: labelFeatures,
        },
        gateFC: gateFeature,
      };
    }, [
      sections,
      plots,
      matchedPlotIds,
      selectedPlotId,
      walkingRoute,
      entrances,
      centerLat,
      centerLng,
      entranceLat,
      entranceLng,
      entranceLabel,
    ]);

  // Sync sections, plots & gate GeoJSON into MapLibre
  useEffect(() => {
    const map = mapRef.current;
    if (!mapLoaded || !isStyleReady(map)) return;

    if (!showPlotOverlay) {
      popupRef.current?.remove();
    }

    (map.getSource("sections-source") as GeoJSONSource | undefined)?.setData(
      showPlotOverlay ? sectionsFC : EMPTY_FC
    );
    (
      map.getSource("sections-labels-source") as GeoJSONSource | undefined
    )?.setData(showPlotOverlay ? sectionLabelsFC : EMPTY_FC);
    (map.getSource("plots-source") as GeoJSONSource | undefined)?.setData(
      showPlotOverlay ? plotsFC : EMPTY_FC
    );
    (
      map.getSource("plots-labels-source") as GeoJSONSource | undefined
    )?.setData(showPlotOverlay ? plotLabelsFC : EMPTY_FC);
    (map.getSource("gate-source") as GeoJSONSource | undefined)?.setData(
      gateFC
    );
  }, [
    sectionsFC,
    sectionLabelsFC,
    plotsFC,
    plotLabelsFC,
    gateFC,
    showPlotOverlay,
    mapLoaded,
  ]);

  // Sync live ghost preview grid into MapLibre at 60fps
  useEffect(() => {
    const map = mapRef.current;
    if (!mapLoaded || !isStyleReady(map)) return;

    const boundarySrc = map.getSource("preview-boundary-source") as
      | GeoJSONSource
      | undefined;
    const plotsSrc = map.getSource("preview-plots-source") as
      | GeoJSONSource
      | undefined;
    const labelsSrc = map.getSource("preview-labels-source") as
      | GeoJSONSource
      | undefined;

    if (!previewGrid || previewGrid.plots.length === 0) {
      boundarySrc?.setData(EMPTY_FC);
      plotsSrc?.setData(EMPTY_FC);
      labelsSrc?.setData(EMPTY_FC);
      return;
    }

    const isOverlapping = Boolean(previewGrid.hasOverlap);

    if (previewGrid.boundary) {
      boundarySrc?.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { overlapping: isOverlapping },
            geometry: previewGrid.boundary,
          },
        ],
      });
    } else {
      boundarySrc?.setData(EMPTY_FC);
    }

    plotsSrc?.setData({
      type: "FeatureCollection",
      features: previewGrid.plots.map((p) => ({
        type: "Feature",
        properties: { plotNumber: p.plotNumber, overlapping: isOverlapping },
        geometry: p.geometry,
      })),
    });

    labelsSrc?.setData({
      type: "FeatureCollection",
      features: previewGrid.plots.map((p) => ({
        type: "Feature",
        properties: {
          label: p.lotNumber
            ? `${p.rowLabel}-${p.lotNumber}-${p.graveNumber}`
            : `${p.rowLabel}-${p.graveNumber}`,
        },
        geometry: {
          type: "Point",
          coordinates: [p.lng, p.lat],
        },
      })),
    });
  }, [previewGrid, mapLoaded]);

  // Sync visitor / staff Walk-to-Plot route
  useEffect(() => {
    const map = mapRef.current;
    if (!mapLoaded || !isStyleReady(map)) return;

    const routeSrc = map.getSource("walking-route-source") as
      | GeoJSONSource
      | undefined;
    if (!walkingRoute) {
      routeSrc?.setData(EMPTY_FC);
      return;
    }

    routeSrc?.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: walkingRoute.routeGeoJson,
        },
      ],
    });

    const coords = walkingRoute.routeGeoJson.coordinates;
    if (coords.length >= 2) {
      const bounds = coords.reduce(
        (b, coord) => b.extend(coord as [number, number]),
        new maplibregl.LngLatBounds(
          coords[0] as [number, number],
          coords[0] as [number, number]
        )
      );

      // Include all 4 corners of the target plot polygon so neither the gate nor the plot is clipped
      try {
        const poly = JSON.parse(
          walkingRoute.targetPlot.geometryGeoJson
        ) as GeoJsonPolygon;
        for (const pt of poly.coordinates?.[0] || []) {
          bounds.extend(pt as [number, number]);
        }
      } catch {
        // Ignore malformed geometry
      }

      const rafId = requestAnimationFrame(() => {
        if (!isStyleReady(map)) return;
        map.resize();
        const containerEl = containerRef.current;
        const w = containerEl?.clientWidth || window.innerWidth;
        const h = containerEl?.clientHeight || window.innerHeight;
        const isNarrowMobile = w < 640;

        const padding =
          isNarrowMobile && rightOverlayPadding > 0
            ? {
                top: 68,
                left: 28,
                right: 28,
                bottom: Math.min(Math.round(h * 0.48), h - 110),
              }
            : {
                top: 85,
                bottom: 90,
                left: isNarrowMobile ? 28 : 100,
                right:
                  rightOverlayPadding > 0
                    ? Math.min(rightOverlayPadding + 40, Math.round(w * 0.55))
                    : isNarrowMobile
                      ? 28
                      : 100,
              };

        map.fitBounds(bounds, {
          padding,
          maxZoom: 20.8,
          duration: 850,
        });
      });

      return () => cancelAnimationFrame(rafId);
    }
  }, [walkingRoute, rightOverlayPadding, mapLoaded]);

  const lastHandledFlyTsRef = useRef<number | null>(null);
  const layoutOverlayRef = useRef({
    rightOverlayPadding,
    hasSelectedPlot: Boolean(selectedPlotId),
  });

  useEffect(() => {
    layoutOverlayRef.current = {
      rightOverlayPadding,
      hasSelectedPlot: Boolean(selectedPlotId),
    };
  }, [rightOverlayPadding, selectedPlotId]);

  // Imperative camera fly-to target (runs once per unique flyToTarget timestamp)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !flyToTarget) return;
    if (lastHandledFlyTsRef.current === flyToTarget.ts) return;
    lastHandledFlyTsRef.current = flyToTarget.ts;

    const rafId = requestAnimationFrame(() => {
      if (!isStyleReady(map)) return;
      map.resize();
      const containerEl = containerRef.current;
      const w = containerEl?.clientWidth || window.innerWidth;
      const h = containerEl?.clientHeight || window.innerHeight;
      const isNarrowMobile = w < 640;
      const { rightOverlayPadding: curRightPad, hasSelectedPlot } =
        layoutOverlayRef.current;
      const hasMobileBottomSheet = w < 1024 && hasSelectedPlot;

      map.flyTo({
        center: [flyToTarget.lng, flyToTarget.lat],
        zoom: flyToTarget.zoom ?? Math.max(map.getZoom(), 20.2),
        padding: {
          top: 56,
          bottom: hasMobileBottomSheet
            ? Math.min(Math.round(h * 0.56), h - 110)
            : 60,
          left: isNarrowMobile ? 24 : 60,
          right:
            curRightPad > 0 && !isNarrowMobile
              ? Math.min(curRightPad + 24, Math.round(w * 0.5))
              : isNarrowMobile
                ? 24
                : 60,
        },
        duration: 650,
        essential: true,
      });
    });

    return () => cancelAnimationFrame(rafId);
  }, [flyToTarget, mapLoaded]);

  const fitFullCemeteryBounds = (animate: boolean) => {
    const map = mapRef.current;
    if (!map) return;

    map.resize();
    const w = containerRef.current?.clientWidth || window.innerWidth;
    const isNarrow = w < 640;

    // 1. If an explicit Reset View area was configured in Site Configuration, frame that exact area
    if (
      resetBounds &&
      Number.isFinite(resetBounds.swLat) &&
      Number.isFinite(resetBounds.swLng) &&
      Number.isFinite(resetBounds.neLat) &&
      Number.isFinite(resetBounds.neLng) &&
      resetBounds.neLat > resetBounds.swLat &&
      resetBounds.neLng > resetBounds.swLng
    ) {
      const configuredBounds = new maplibregl.LngLatBounds(
        [resetBounds.swLng, resetBounds.swLat],
        [resetBounds.neLng, resetBounds.neLat]
      );
      map.fitBounds(configuredBounds, {
        padding: isNarrow
          ? { top: 52, bottom: 58, left: 18, right: 18 }
          : { top: 44, bottom: 52, left: 44, right: 44 },
        bearing: 0,
        pitch: 0,
        maxZoom: 21.8,
        duration: animate ? 800 : 0,
      });
      return;
    }

    // 2. Fallback automatic parcel envelope around cemetery center + nearby entrances, sections & plots
    const swCorner = offsetLngLatByFeet(centerLng, centerLat, -250, -250);
    const neCorner = offsetLngLatByFeet(centerLng, centerLat, 270, 310);
    const bounds = new maplibregl.LngLatBounds(swCorner, neCorner);

    const isNearCenter = (lng: number, lat: number) =>
      Math.abs(lat - centerLat) < 0.08 && Math.abs(lng - centerLng) < 0.08;

    const effectiveEntrances =
      entrances && entrances.length > 0
        ? entrances
        : resolveCemeteryEntrances({
            centerLat,
            centerLng,
            entranceLat,
            entranceLng,
            entranceLabel,
          });

    for (const ent of effectiveEntrances) {
      if (isNearCenter(ent.lng, ent.lat)) {
        bounds.extend([ent.lng, ent.lat]);
      }
    }

    for (const sec of sections) {
      try {
        const poly = JSON.parse(sec.boundaryGeoJson) as GeoJsonPolygon;
        for (const pt of poly.coordinates?.[0] || []) {
          if (isNearCenter(pt[0], pt[1])) {
            bounds.extend(pt as [number, number]);
          }
        }
      } catch {
        // Ignore malformed geometry
      }
    }

    for (const plot of plots) {
      if (isNearCenter(plot.lng, plot.lat)) {
        bounds.extend([plot.lng, plot.lat]);
      }
    }

    map.fitBounds(bounds, {
      padding: isNarrow
        ? { top: 58, bottom: 66, left: 22, right: 22 }
        : { top: 60, bottom: 70, left: 60, right: 60 },
      bearing: 0,
      pitch: 0,
      maxZoom: Math.max(18.6, defaultZoom),
      duration: animate ? 800 : 0,
    });
  };

  const resetViewSignature = resetBounds
    ? `box:${resetBounds.swLat},${resetBounds.swLng},${resetBounds.neLat},${resetBounds.neLng}`
    : `center:${centerLat},${centerLng},${defaultZoom}`;
  const prevResetSignatureRef = useRef<string | null>(null);

  // Fit the full cemetery grounds on initial map load and whenever configured Reset View bounds change
  useEffect(() => {
    if (!mapLoaded) return;
    if (!didInitialFitRef.current) {
      didInitialFitRef.current = true;
      prevResetSignatureRef.current = resetViewSignature;
      fitFullCemeteryBounds(false);
      return;
    }
    if (prevResetSignatureRef.current !== resetViewSignature) {
      prevResetSignatureRef.current = resetViewSignature;
      fitFullCemeteryBounds(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapLoaded, resetViewSignature]);

  const handleRecenter = () => {
    if (readOnlyVisitorMode) {
      onSelectPlot(null);
    }
    requestAnimationFrame(() => {
      fitFullCemeteryBounds(true);
    });
  };

  return (
    <div className="relative w-full h-full select-none overflow-hidden bg-slate-950">
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-Left GIS Mode Toolbar & Contextual Stack */}
      <div className="absolute top-3 left-3 right-3 sm:right-auto z-10 flex flex-col items-start gap-2 pointer-events-none">
        <div className="flex items-start gap-1.5 sm:gap-2 max-w-full overflow-x-auto no-scrollbar pointer-events-auto">
          {!readOnlyVisitorMode && (
            <div className="flex items-start gap-1.5 shrink-0 rounded-xl bg-slate-900/92 border border-slate-700/70 p-1.5 shadow-xl backdrop-blur-md">
              {/* Primary Plot Tools Column: Select / Move Plot / Add Plot */}
              <div className="flex flex-col gap-1 min-w-[106px]">
                <button
                  type="button"
                  onClick={() => onChangeToolMode("SELECT")}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    toolMode === "SELECT"
                      ? "bg-emerald-500 text-slate-950 shadow-sm font-semibold"
                      : "text-slate-300 hover:bg-slate-800"
                  }`}
                  title="Inspect and select plots"
                >
                  <MousePointer className="w-3.5 h-3.5 shrink-0" />
                  <span>Select</span>
                </button>

                {selectedPlot && onMovePlot && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeToolMode(
                        toolMode === "MOVE_PLOT" ? "SELECT" : "MOVE_PLOT"
                      )
                    }
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                      toolMode === "MOVE_PLOT"
                        ? "bg-amber-400 text-slate-950 shadow-sm font-semibold"
                        : "bg-amber-500/15 text-amber-200 border border-amber-400/40 hover:bg-amber-500/25"
                    }`}
                    title={`Drag ${selectedPlot.plotNumber} with your mouse or click to move it`}
                  >
                    <Move className="w-3.5 h-3.5 shrink-0" />
                    <span>Move Plot</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onChangeToolMode("ADD_SINGLE_PLOT")}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    toolMode === "ADD_SINGLE_PLOT"
                      ? "bg-emerald-400 text-slate-950 shadow-sm font-semibold"
                      : "text-slate-300 hover:bg-slate-800"
                  }`}
                  title="Click map to place a single individual plot in a section"
                >
                  <PlusSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>Add Plot</span>
                </button>
              </div>

              {/* Secondary Tools Column: Sections & Survey */}
              <div className="flex flex-col gap-1 border-l border-slate-700/70 pl-1.5">
                {onOpenSections && (
                  <button
                    type="button"
                    onClick={onOpenSections}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                      isSectionsPanelOpen
                        ? "bg-indigo-500 text-white shadow-sm font-semibold"
                        : "text-slate-300 hover:bg-slate-800"
                    }`}
                    title="Modify existing sections or create a new section"
                  >
                    <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                    <span>Sections</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onChangeToolMode("MEASURE")}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    toolMode === "MEASURE"
                      ? "bg-amber-400 text-slate-950 shadow-sm font-semibold"
                      : "text-slate-300 hover:bg-slate-800"
                  }`}
                  title="Survey distance & compass bearing between two points"
                >
                  <Ruler className="w-3.5 h-3.5 shrink-0" />
                  <span>Survey</span>
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowPlotOverlay((prev) => !prev)}
            className={`shrink-0 flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium shadow-xl backdrop-blur-md transition cursor-pointer ${
              showPlotOverlay
                ? "bg-slate-900/92 border-slate-700/70 text-slate-200 hover:bg-slate-800 hover:text-white"
                : "bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30"
            }`}
            title={
              showPlotOverlay
                ? "Hide plot and section boundaries to view raw satellite imagery"
                : "Show plot and section boundaries"
            }
          >
            {showPlotOverlay ? (
              <>
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                <span>Hide Plots</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-amber-300" />
                <span>Show Plots</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRecenter}
            className="shrink-0 flex items-center gap-1.5 rounded-xl bg-slate-900/92 border border-slate-700/70 px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white shadow-xl backdrop-blur-md transition cursor-pointer"
            title="Reset Cemetery Overview"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Reset View</span>
          </button>
        </div>

        {/* Search & Tools button when staff sidebar is collapsed */}
        {onOpenSearchTools && toolMode === "SELECT" && (
          <button
            type="button"
            onClick={onOpenSearchTools}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl bg-slate-900/92 hover:bg-slate-800 border border-slate-700/80 px-3 py-2 text-xs font-semibold text-emerald-300 shadow-xl backdrop-blur-md transition cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search & Tools</span>
          </button>
        )}

        {/* Contextual Active Tool Banner */}
        {toolMode !== "SELECT" && (
          <div className="pointer-events-auto sm:max-w-md rounded-xl bg-cyan-950/92 border border-cyan-400/40 px-3 py-2 text-xs text-cyan-100 shadow-lg backdrop-blur-md flex items-center justify-between gap-3">
            <div>
              {toolMode === "MOVE_PLOT" && (
                <span>
                  <strong>
                    Move Plot
                    {selectedPlot ? ` (${selectedPlot.plotNumber})` : ""}:
                  </strong>{" "}
                  Drag the plot with your mouse, or click any spot on the map to
                  reposition it.
                  {moveDragDeltaFt !== null && moveDragDeltaFt > 0.1
                    ? ` (${moveDragDeltaFt.toFixed(1)} ft)`
                    : ""}
                </span>
              )}
              {toolMode === "GRID_ORIGIN" && (
                <span>
                  {previewGrid?.origin ? (
                    <>
                      <strong>Move Plot Section:</strong> Click and drag the
                      preview section with your mouse to reposition it.
                    </>
                  ) : (
                    <>
                      <strong>Plot Editor Origin:</strong> Click anywhere on
                      the map to anchor the bottom-left corner of your new plot
                      rows.
                    </>
                  )}
                </span>
              )}
              {toolMode === "BASELINE_ALIGN" && (
                <span>
                  <strong>Draw Row Line:</strong>{" "}
                  {anchorPointA
                    ? "Now click the end of the row to set the angle and number of plots."
                    : "Click the start of Row 1 on the satellite map."}
                </span>
              )}
              {toolMode === "ADD_SINGLE_PLOT" && (
                <span>
                  <strong>Add Single Plot:</strong> Click any open lawn spot to
                  place an individual plot
                  {activeSinglePlotSectionLabel
                    ? ` in ${activeSinglePlotSectionLabel}`
                    : ""}
                  .
                </span>
              )}
              {toolMode === "MEASURE" && (
                <span>
                  <strong>Survey Tape:</strong>{" "}
                  {anchorPointA
                    ? "Move cursor and click Point B to lock survey measurement."
                    : "Click Point A to measure real-world feet & compass bearing."}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onChangeToolMode("SELECT")}
              className="shrink-0 rounded-md bg-cyan-400/20 px-2 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/30"
            >
              Done
            </button>
          </div>
        )}

        {/* Survey Measurement Readout */}
        {measureSummary && (
          <div className="pointer-events-auto rounded-xl bg-amber-950/95 border border-amber-400/40 px-3.5 py-2 text-xs text-amber-100 shadow-lg flex items-center gap-3">
            <Compass className="w-4 h-4 text-amber-300" />
            <div>
              <span className="font-bold text-amber-200">
                {measureSummary.distanceFt} ft
              </span>{" "}
              ({measureSummary.distanceMeters} m) • Bearing{" "}
              <span className="font-mono font-semibold">
                {measureSummary.bearingDeg}°
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMeasureSummary(null);
                setAnchorPointA(null);
                anchorARef.current = null;
                const map = mapRef.current;
                if (isStyleReady(map)) {
                  const lineSrc = map.getSource("interactive-line-source") as
                    | GeoJSONSource
                    | undefined;
                  lineSrc?.setData(EMPTY_FC);
                }
              }}
              className="text-[11px] text-amber-300 hover:underline ml-1 cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Bottom Legend + Live Telemetry Bar */}
      <div className="absolute bottom-8 left-3 max-w-[calc(100%-64px)] z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 sm:gap-3 rounded-xl bg-slate-900/90 border border-slate-700/70 px-2.5 sm:px-3 py-1.5 text-[10.5px] sm:text-[11px] text-slate-300 shadow-lg backdrop-blur-md">
        {(
          [
            ["AVAILABLE", "Avail"],
            ["RESERVED", "Reserved"],
            ["OCCUPIED", "Occupied"],
            ["MAINTENANCE", "Hold"],
          ] as const
        ).map(([key, shortLabel]) => {
          const meta = PLOT_STATUS_META[key];
          return (
            <div key={key} className="flex items-center gap-1">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block border border-white/40 shrink-0"
                style={{ backgroundColor: meta.fill }}
              />
              <span className="sm:hidden">{shortLabel}</span>
              <span className="hidden sm:inline">{meta.label}</span>
            </div>
          );
        })}
        {previewGrid && previewGrid.plots.length > 0 && (
          <div className="flex items-center gap-1.5 text-cyan-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm inline-block bg-cyan-400/70 border border-cyan-200" />
            <span>Ghost Preview ({previewGrid.plots.length})</span>
          </div>
        )}
        <span className="hidden sm:inline text-slate-600">|</span>
        <span className="hidden sm:inline font-mono text-[10.5px] text-slate-400">
          Zoom {zoomLevel}
          {cursorCoords
            ? ` • ${cursorCoords[1].toFixed(5)}°, ${cursorCoords[0].toFixed(5)}°`
            : ""}
        </span>
      </div>
    </div>
  );
}
