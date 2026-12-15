"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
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
import {
  buildUnifiedMapStyle,
  EMPTY_FC,
  escapeHtml,
  getPolygonCenter,
  isStyleReady,
} from "./map/mapStyle";
import MapOverlays from "./map/MapOverlays";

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
  userLocation?: { lat: number; lng: number; accuracyMeters?: number } | null;
}

if (typeof window !== "undefined") {
  maplibregl.setWorkerUrl("/maplibre-gl-worker.js");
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
  userLocation = null,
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

  // Sync live GPS user location blue dot & direct GPS-to-grave connector line
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !isStyleReady(map)) return;
    const gpsSrc = map.getSource("user-gps-source") as GeoJSONSource | undefined;
    const gpsLineSrc = map.getSource("user-gps-line-source") as
      | GeoJSONSource
      | undefined;
    if (!gpsSrc || !gpsLineSrc) return;

    if (!userLocation) {
      gpsSrc.setData(EMPTY_FC);
      gpsLineSrc.setData(EMPTY_FC);
      return;
    }

    gpsSrc.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { accuracy: userLocation.accuracyMeters ?? 0 },
          geometry: {
            type: "Point",
            coordinates: [userLocation.lng, userLocation.lat],
          },
        },
      ],
    });

    if (selectedPlot) {
      gpsLineSrc.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: [
                [userLocation.lng, userLocation.lat],
                [selectedPlot.lng, selectedPlot.lat],
              ],
            },
          },
        ],
      });
    } else {
      gpsLineSrc.setData(EMPTY_FC);
    }
  }, [userLocation, selectedPlot, mapLoaded]);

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

      <MapOverlays
        readOnlyVisitorMode={readOnlyVisitorMode}
        toolMode={toolMode}
        onChangeToolMode={onChangeToolMode}
        selectedPlot={selectedPlot}
        hasOnMovePlot={Boolean(onMovePlot)}
        onOpenSections={onOpenSections}
        isSectionsPanelOpen={isSectionsPanelOpen}
        showPlotOverlay={showPlotOverlay}
        onTogglePlotOverlay={() => setShowPlotOverlay((prev) => !prev)}
        onRecenter={handleRecenter}
        onOpenSearchTools={onOpenSearchTools}
        moveDragDeltaFt={moveDragDeltaFt}
        hasPreviewOrigin={Boolean(previewGrid?.origin)}
        previewCount={previewGrid?.plots.length ?? 0}
        hasAnchorPointA={Boolean(anchorPointA)}
        activeSinglePlotSectionLabel={activeSinglePlotSectionLabel}
        measureSummary={measureSummary}
        onClearMeasure={() => {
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
        zoomLevel={zoomLevel}
        cursorCoords={cursorCoords}
      />
    </div>
  );
}
