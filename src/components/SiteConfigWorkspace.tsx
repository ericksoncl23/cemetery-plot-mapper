"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, StyleSpecification } from "maplibre-gl";
import {
  ArrowLeft,
  Check,
  Compass,
  Crop,
  Crosshair,
  ExternalLink,
  Frame,
  LocateFixed,
  MapPin,
  Maximize2,
  MousePointer,
  Plus,
  Save,
  Search,
  Settings,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import BackupPanel from "@/components/BackupPanel";
import {
  CemeteryEntrance,
  GeoJsonPolygon,
  getConfiguredResetBounds,
  LngLatTuple,
  measureBaseline,
  offsetLngLatByFeet,
  resolveCemeteryEntrances,
} from "@/lib/geo";
import { CemeteryOverview, ResetViewBounds } from "@/lib/types";
import type { GeocodeSearchCandidate } from "@/app/api/cemetery/geocode/route";

type ConfigMapMode =
  | "BROWSE"
  | "DRAW_BOUNDS"
  | "ADD_ENTRANCE"
  | "MOVE_ENTRANCE";
type CornerKey = "SW" | "NW" | "NE" | "SE";

interface SiteConfigWorkspaceProps {
  currentUser: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
}

const EMPTY_FC = {
  type: "FeatureCollection" as const,
  features: [],
};

if (typeof window !== "undefined") {
  maplibregl.setWorkerUrl("/maplibre-gl-worker.js");
}

function isStyleReady(map: maplibregl.Map | null): map is maplibregl.Map {
  return Boolean(
    map &&
      (map as unknown as { style?: { _loaded?: boolean } }).style?._loaded
  );
}

function normalizeBox(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): ResetViewBounds {
  return {
    swLat: Number(Math.min(aLat, bLat).toFixed(7)),
    swLng: Number(Math.min(aLng, bLng).toFixed(7)),
    neLat: Number(Math.max(aLat, bLat).toFixed(7)),
    neLng: Number(Math.max(aLng, bLng).toFixed(7)),
  };
}

function computeInitialEditorBounds(cemetery: CemeteryOverview): ResetViewBounds {
  const explicit = getConfiguredResetBounds(cemetery);
  if (explicit) return explicit;

  const sw = offsetLngLatByFeet(cemetery.centerLng, cemetery.centerLat, -250, -250);
  const ne = offsetLngLatByFeet(cemetery.centerLng, cemetery.centerLat, 270, 310);
  let minLng = sw[0];
  let minLat = sw[1];
  let maxLng = ne[0];
  let maxLat = ne[1];

  const isNear = (lng: number, lat: number) =>
    Math.abs(lat - cemetery.centerLat) < 0.08 &&
    Math.abs(lng - cemetery.centerLng) < 0.08;

  const extendPt = (lng: number, lat: number) => {
    if (!isNear(lng, lat)) return;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  };

  for (const ent of resolveCemeteryEntrances(cemetery)) {
    extendPt(ent.lng, ent.lat);
  }
  for (const sec of cemetery.sections) {
    try {
      const poly = JSON.parse(sec.boundaryGeoJson) as GeoJsonPolygon;
      for (const pt of poly.coordinates?.[0] || []) {
        extendPt(pt[0], pt[1]);
      }
    } catch {
      // Ignore malformed section geometry
    }
  }
  for (const p of cemetery.plots) {
    extendPt(p.lng, p.lat);
  }

  return normalizeBox(minLat, minLng, maxLat, maxLng);
}

function defaultParcelBoundsAroundPoint(
  lng: number,
  lat: number,
  halfWidthFt = 280,
  halfHeightFt = 260
): ResetViewBounds {
  const sw = offsetLngLatByFeet(lng, lat, -halfWidthFt, -halfHeightFt);
  const ne = offsetLngLatByFeet(lng, lat, halfWidthFt, halfHeightFt);
  return normalizeBox(sw[1], sw[0], ne[1], ne[0]);
}

function buildConfigMapStyle(): StyleSpecification {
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
      "existing-sections-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "existing-plots-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "reset-mask-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "reset-box-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "reset-handles-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
      "entrance-pin-source": {
        type: "geojson",
        data: EMPTY_FC,
        maxzoom: 22,
        tolerance: 0,
      },
    },
    layers: [
      {
        id: "satellite-bg",
        type: "background",
        paint: { "background-color": "#0d1726" },
      },
      {
        id: "satellite-tiles",
        type: "raster",
        source: "esri-satellite",
        paint: {
          "raster-opacity": 1,
          "raster-contrast": 0.06,
          "raster-saturation": 0.05,
        },
      },
      {
        id: "existing-sections-fill",
        type: "fill",
        source: "existing-sections-source",
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0.1,
        },
      },
      {
        id: "existing-sections-line",
        type: "line",
        source: "existing-sections-source",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 1.8,
          "line-dasharray": [3, 2],
          "line-opacity": 0.8,
        },
      },
      {
        id: "existing-plots-fill",
        type: "fill",
        source: "existing-plots-source",
        paint: {
          "fill-color": "#38bdf8",
          "fill-opacity": 0.35,
        },
      },
      {
        id: "existing-plots-outline",
        type: "line",
        source: "existing-plots-source",
        paint: {
          "line-color": "rgba(255,255,255,0.65)",
          "line-width": 1,
        },
      },
      // Spotlight mask outside the configured Reset View rectangle
      {
        id: "reset-outside-mask",
        type: "fill",
        source: "reset-mask-source",
        paint: {
          "fill-color": "#020617",
          "fill-opacity": 0.38,
        },
      },
      {
        id: "reset-box-fill",
        type: "fill",
        source: "reset-box-source",
        paint: {
          "fill-color": "#22d3ee",
          "fill-opacity": 0.06,
        },
      },
      {
        id: "reset-box-casing",
        type: "line",
        source: "reset-box-source",
        paint: {
          "line-color": "#020617",
          "line-width": 4.5,
          "line-opacity": 0.75,
        },
      },
      {
        id: "reset-box-outline",
        type: "line",
        source: "reset-box-source",
        paint: {
          "line-color": "#22d3ee",
          "line-width": 2.5,
          "line-dasharray": [3, 2],
        },
      },
      {
        id: "reset-corner-handles",
        type: "circle",
        source: "reset-handles-source",
        paint: {
          "circle-radius": 7,
          "circle-color": "#22d3ee",
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#0f172a",
        },
      },
      {
        id: "entrance-pin-circle",
        type: "circle",
        source: "entrance-pin-source",
        paint: {
          "circle-radius": [
            "case",
            ["boolean", ["get", "active"], false],
            9.5,
            7.5,
          ],
          "circle-color": [
            "case",
            ["boolean", ["get", "active"], false],
            "#f59e0b",
            "#10b981",
          ],
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#ffffff",
        },
      },
      {
        id: "entrance-pin-label",
        type: "symbol",
        source: "entrance-pin-source",
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Open Sans Semibold"],
          "text-size": 11,
          "text-offset": [0, 1.3],
          "text-anchor": "top",
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": [
            "case",
            ["boolean", ["get", "active"], false],
            "#fef3c7",
            "#ecfdf5",
          ],
          "text-halo-color": "#020617",
          "text-halo-width": 2,
        },
      },
    ],
  };
}

export default function SiteConfigWorkspace({
  currentUser,
}: SiteConfigWorkspaceProps) {
  const router = useRouter();
  const isAdmin = currentUser.role === "ADMIN";

  const [cemetery, setCemetery] = useState<CemeteryOverview | null>(null);
  const [loading, setLoading] = useState(true);

  // Profile fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [zip, setZip] = useState("");
  const [hours, setHours] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  // Geospatial & Reset View Area fields
  const [resetBounds, setResetBounds] = useState<ResetViewBounds>({
    swLat: 39.8276,
    swLng: -98.5805,
    neLat: 39.829,
    neLng: -98.5785,
  });
  const [defaultZoom, setDefaultZoom] = useState<number>(18.4);
  const [entrances, setEntrances] = useState<CemeteryEntrance[]>([
    {
      id: "main",
      name: "Main Entrance",
      shortLabel: "Main Entrance",
      lat: 39.8283,
      lng: -98.5788,
      laneLat: 39.8283,
    },
  ]);
  const [activeEntranceId, setActiveEntranceId] = useState<string | null>(null);
  const [expandedEntranceCoordsId, setExpandedEntranceCoordsId] = useState<
    string | null
  >(null);
  const [showNumericCoords, setShowNumericCoords] = useState(false);

  // Geocoder search state
  const [geoQuery, setGeoQuery] = useState("");
  const [searchingGeo, setSearchingGeo] = useState(false);
  const [geoResults, setGeoResults] = useState<GeocodeSearchCandidate[]>([]);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Save state
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Interactive Map state
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapMode, setMapMode] = useState<ConfigMapMode>("BROWSE");
  const [cursorCoords, setCursorCoords] = useState<LngLatTuple | null>(null);
  const [liveZoom, setLiveZoom] = useState<number>(18.4);
  const didInitialFitRef = useRef(false);

  // Refs for smooth 60fps corner/box/entrance dragging inside MapLibre listeners
  const mapModeRef = useRef<ConfigMapMode>(mapMode);
  const resetBoundsRef = useRef<ResetViewBounds>(resetBounds);
  const activeEntranceIdRef = useRef<string | null>(activeEntranceId);
  const dragInteractionRef = useRef<
    | {
        kind: "CORNER";
        anchorLat: number;
        anchorLng: number;
      }
    | {
        kind: "DRAW_NEW";
        startLat: number;
        startLng: number;
      }
    | {
        kind: "ENTRANCE";
        entranceId: string;
      }
    | null
  >(null);
  const drawClickAnchorRef = useRef<LngLatTuple | null>(null);
  const [prevMapMode, setPrevMapMode] = useState<ConfigMapMode>(mapMode);
  const [drawAnchorState, setDrawAnchorState] = useState<LngLatTuple | null>(
    null
  );

  if (prevMapMode !== mapMode) {
    setPrevMapMode(mapMode);
    setDrawAnchorState(null);
  }

  useEffect(() => {
    mapModeRef.current = mapMode;
    drawClickAnchorRef.current = null;
  }, [mapMode]);

  useEffect(() => {
    resetBoundsRef.current = resetBounds;
  }, [resetBounds]);

  useEffect(() => {
    activeEntranceIdRef.current = activeEntranceId;
  }, [activeEntranceId]);

  const markDirty = useCallback(() => {
    setIsDirty(true);
    setSaveSuccess(null);
  }, []);

  // Load current cemetery configuration
  useEffect(() => {
    let active = true;
    fetch("/api/cemetery", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CemeteryOverview | null) => {
        if (!active || !data) return;
        setCemetery(data);
        setName(data.name || "");
        setDescription(data.description || "");
        setAddress(data.address || "");
        setCity(data.city || "");
        setStateCode(data.state || "");
        setZip(data.zip || "");
        setHours(data.hours || "");
        setPhone(data.phone || "");
        setEmail(data.email || "");
        setDefaultZoom(data.defaultZoom || 18.4);
        const initialEnts = resolveCemeteryEntrances(data);
        setEntrances(initialEnts);
        setActiveEntranceId(initialEnts[0]?.id || null);
        setResetBounds(computeInitialEditorBounds(data));
        if (typeof document !== "undefined") {
          document.title = `Site Configuration — ${data.name}`;
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Derived center & real-world dimensions (feet + acres) of Reset View area
  const boxMetrics = useMemo(() => {
    const centerLat = Number(
      ((resetBounds.swLat + resetBounds.neLat) / 2).toFixed(7)
    );
    const centerLng = Number(
      ((resetBounds.swLng + resetBounds.neLng) / 2).toFixed(7)
    );
    const widthFt = measureBaseline(
      resetBounds.swLng,
      centerLat,
      resetBounds.neLng,
      centerLat
    ).distanceFt;
    const heightFt = measureBaseline(
      centerLng,
      resetBounds.swLat,
      centerLng,
      resetBounds.neLat
    ).distanceFt;
    const acres = (widthFt * heightFt) / 43560;
    return {
      centerLat,
      centerLng,
      widthFt: Math.round(widthFt),
      heightFt: Math.round(heightFt),
      acres: acres >= 10 ? acres.toFixed(1) : acres.toFixed(2),
    };
  }, [resetBounds]);

  // Warn if existing plots exist far (> ~1 mile) from the newly configured Reset View center
  const distantExistingPlotsCount = useMemo(() => {
    if (!cemetery || cemetery.plots.length === 0) return 0;
    return cemetery.plots.filter(
      (p) =>
        Math.abs(p.lat - boxMetrics.centerLat) > 0.02 ||
        Math.abs(p.lng - boxMetrics.centerLng) > 0.02
    ).length;
  }, [cemetery, boxMetrics.centerLat, boxMetrics.centerLng]);

  const previewFitResetBounds = useCallback(
    (targetBox: ResetViewBounds, animate = true) => {
      const map = mapRef.current;
      if (!map) return;
      map.resize();
      const w = mapContainerRef.current?.clientWidth || window.innerWidth;
      const isNarrow = w < 640;
      map.fitBounds(
        new maplibregl.LngLatBounds(
          [targetBox.swLng, targetBox.swLat],
          [targetBox.neLng, targetBox.neLat]
        ),
        {
          padding: isNarrow
            ? { top: 52, bottom: 58, left: 22, right: 22 }
            : { top: 48, bottom: 56, left: 48, right: 48 },
          bearing: 0,
          pitch: 0,
          maxZoom: 21.8,
          duration: animate ? 750 : 0,
        }
      );
    },
    []
  );

  // Initialize MapLibre instance once cemetery data is loaded
  useEffect(() => {
    if (loading || !mapContainerRef.current || mapRef.current) return;

    let disposed = false;
    maplibregl.setWorkerUrl("/maplibre-gl-worker.js");

    const initialCenter: LngLatTuple = [
      (resetBounds.swLng + resetBounds.neLng) / 2,
      (resetBounds.swLat + resetBounds.neLat) / 2,
    ];

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: buildConfigMapStyle(),
      center: initialCenter,
      zoom: defaultZoom,
      maxZoom: 22.5,
      minZoom: 3,
      pitchWithRotate: false,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true }),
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

    const markReady = () => {
      if (!disposed && isStyleReady(map)) {
        setMapLoaded(true);
      }
    };
    map.on("style.load", markReady);
    map.on("load", markReady);

    map.on("zoom", () => {
      setLiveZoom(Number(map.getZoom().toFixed(2)));
    });

    map.on("mousedown", (e) => {
      if (e.originalEvent && e.originalEvent.button !== 0) return;
      if (!isStyleReady(map)) return;

      const mode = mapModeRef.current;

      // 1. Check if grabbing any Entrance Gate pin
      if (map.getLayer("entrance-pin-circle")) {
        const hitEnt = map.queryRenderedFeatures(e.point, {
          layers: ["entrance-pin-circle"],
        });
        if (hitEnt.length > 0 && mode === "BROWSE") {
          const entId = String(hitEnt[0].properties?.id || "");
          if (entId) {
            e.preventDefault();
            setActiveEntranceId(entId);
            map.getCanvas().style.cursor = "grabbing";
            dragInteractionRef.current = {
              kind: "ENTRANCE",
              entranceId: entId,
            };
            return;
          }
        }
      }

      // 2. Check if grabbing one of the 4 Reset View corner handles
      if (
        map.getLayer("reset-corner-handles") &&
        mode !== "ADD_ENTRANCE" &&
        mode !== "MOVE_ENTRANCE"
      ) {
        const hitHandle = map.queryRenderedFeatures(e.point, {
          layers: ["reset-corner-handles"],
        });
        if (hitHandle.length > 0) {
          const corner = String(
            hitHandle[0].properties?.corner || ""
          ) as CornerKey;
          const cur = resetBoundsRef.current;
          let anchorLat = cur.swLat;
          let anchorLng = cur.swLng;
          if (corner === "SW") {
            anchorLat = cur.neLat;
            anchorLng = cur.neLng;
          } else if (corner === "NE") {
            anchorLat = cur.swLat;
            anchorLng = cur.swLng;
          } else if (corner === "NW") {
            anchorLat = cur.swLat;
            anchorLng = cur.neLng;
          } else if (corner === "SE") {
            anchorLat = cur.neLat;
            anchorLng = cur.swLng;
          }
          e.preventDefault();
          map.getCanvas().style.cursor = "grabbing";
          dragInteractionRef.current = {
            kind: "CORNER",
            anchorLat,
            anchorLng,
          };
          return;
        }
      }

      // 3. Click-and-drag rectangle drawing in DRAW_BOUNDS mode
      if (mode === "DRAW_BOUNDS" && !drawClickAnchorRef.current) {
        e.preventDefault();
        map.getCanvas().style.cursor = "crosshair";
        dragInteractionRef.current = {
          kind: "DRAW_NEW",
          startLat: e.lngLat.lat,
          startLng: e.lngLat.lng,
        };
      }
    });

    map.on("mousemove", (e) => {
      const lng = Number(e.lngLat.lng.toFixed(6));
      const lat = Number(e.lngLat.lat.toFixed(6));
      setCursorCoords([lng, lat]);

      if (!isStyleReady(map)) return;

      const activeDrag = dragInteractionRef.current;
      if (activeDrag) {
        if (activeDrag.kind === "ENTRANCE") {
          const nextLng = Number(e.lngLat.lng.toFixed(7));
          const nextLat = Number(e.lngLat.lat.toFixed(7));
          setEntrances((prev) =>
            prev.map((ent) =>
              ent.id === activeDrag.entranceId
                ? {
                    id: ent.id,
                    name: ent.name,
                    shortLabel: ent.name,
                    lat: nextLat,
                    lng: nextLng,
                    laneLat: nextLat,
                  }
                : ent
            )
          );
          markDirty();
          return;
        }
        if (activeDrag.kind === "CORNER") {
          const next = normalizeBox(
            activeDrag.anchorLat,
            activeDrag.anchorLng,
            e.lngLat.lat,
            e.lngLat.lng
          );
          if (
            next.neLat - next.swLat >= 0.00008 &&
            next.neLng - next.swLng >= 0.00008
          ) {
            setResetBounds(next);
            markDirty();
          }
          return;
        }
        if (activeDrag.kind === "DRAW_NEW") {
          const dLat = Math.abs(e.lngLat.lat - activeDrag.startLat);
          const dLng = Math.abs(e.lngLat.lng - activeDrag.startLng);
          if (dLat >= 0.00006 && dLng >= 0.00006) {
            setResetBounds(
              normalizeBox(
                activeDrag.startLat,
                activeDrag.startLng,
                e.lngLat.lat,
                e.lngLat.lng
              )
            );
            markDirty();
          }
          return;
        }
      }

      // 2-click rubber-band rectangle preview in DRAW_BOUNDS mode
      if (mapModeRef.current === "DRAW_BOUNDS" && drawClickAnchorRef.current) {
        const [aLng, aLat] = drawClickAnchorRef.current;
        if (
          Math.abs(e.lngLat.lat - aLat) >= 0.00006 &&
          Math.abs(e.lngLat.lng - aLng) >= 0.00006
        ) {
          setResetBounds(normalizeBox(aLat, aLng, e.lngLat.lat, e.lngLat.lng));
          markDirty();
        }
        map.getCanvas().style.cursor = "crosshair";
        return;
      }

      if (mapModeRef.current !== "BROWSE") {
        map.getCanvas().style.cursor = "crosshair";
        return;
      }

      // Hover cursor feedback on corner handles & entrance pin
      const hitCorner = map.getLayer("reset-corner-handles")
        ? map.queryRenderedFeatures(e.point, {
            layers: ["reset-corner-handles"],
          })
        : [];
      if (hitCorner.length > 0) {
        const c = String(hitCorner[0].properties?.corner || "");
        map.getCanvas().style.cursor =
          c === "NW" || c === "SE" ? "nwse-resize" : "nesw-resize";
        return;
      }

      const hitEntrance = map.getLayer("entrance-pin-circle")
        ? map.queryRenderedFeatures(e.point, {
            layers: ["entrance-pin-circle"],
          })
        : [];
      if (hitEntrance.length > 0) {
        map.getCanvas().style.cursor = "grab";
        return;
      }

      map.getCanvas().style.cursor = "";
    });

    const finishDrag = (e?: maplibregl.MapMouseEvent | MouseEvent) => {
      const activeDrag = dragInteractionRef.current;
      if (!activeDrag) return;
      dragInteractionRef.current = null;

      if (activeDrag.kind === "DRAW_NEW") {
        // Check if it was a single click rather than a drag; if so, engage 2-click mode
        if (e && "lngLat" in e) {
          const dLat = Math.abs(e.lngLat.lat - activeDrag.startLat);
          const dLng = Math.abs(e.lngLat.lng - activeDrag.startLng);
          if (dLat < 0.00006 || dLng < 0.00006) {
            const pt: LngLatTuple = [activeDrag.startLng, activeDrag.startLat];
            drawClickAnchorRef.current = pt;
            setDrawAnchorState(pt);
            return;
          }
        }
        setMapMode("BROWSE");
      }

      if (isStyleReady(map)) {
        map.getCanvas().style.cursor = "";
      }
    };

    map.on("mouseup", finishDrag);
    const handleWindowMouseUp = (ev: MouseEvent) => finishDrag(ev);
    window.addEventListener("mouseup", handleWindowMouseUp);

    map.on("click", (e) => {
      const mode = mapModeRef.current;
      const nextLng = Number(e.lngLat.lng.toFixed(7));
      const nextLat = Number(e.lngLat.lat.toFixed(7));

      if (mode === "ADD_ENTRANCE") {
        const newId = `ent-${Date.now()}`;
        setEntrances((prev) => {
          const nextNum = prev.length + 1;
          const defaultName =
            prev.length === 0 ? "Main Entrance" : `Entrance ${nextNum}`;
          return [
            ...prev,
            {
              id: newId,
              name: defaultName,
              shortLabel: defaultName,
              lat: nextLat,
              lng: nextLng,
              laneLat: nextLat,
            },
          ];
        });
        setActiveEntranceId(newId);
        markDirty();
        setMapMode("BROWSE");
        return;
      }

      if (mode === "MOVE_ENTRANCE") {
        const targetId = activeEntranceIdRef.current;
        if (targetId) {
          setEntrances((prev) =>
            prev.map((ent) =>
              ent.id === targetId
                ? {
                    id: ent.id,
                    name: ent.name,
                    shortLabel: ent.name,
                    lat: nextLat,
                    lng: nextLng,
                    laneLat: nextLat,
                  }
                : ent
            )
          );
          markDirty();
        }
        setMapMode("BROWSE");
        return;
      }

      if (mode === "DRAW_BOUNDS" && drawClickAnchorRef.current) {
        const [aLng, aLat] = drawClickAnchorRef.current;
        if (
          Math.abs(e.lngLat.lat - aLat) >= 0.00006 &&
          Math.abs(e.lngLat.lng - aLng) >= 0.00006
        ) {
          setResetBounds(normalizeBox(aLat, aLng, e.lngLat.lat, e.lngLat.lng));
          markDirty();
          drawClickAnchorRef.current = null;
          setDrawAnchorState(null);
          setMapMode("BROWSE");
        }
        return;
      }

      // In BROWSE mode, clicking an entrance pin selects/highlights it in the list
      if (
        mode === "BROWSE" &&
        isStyleReady(map) &&
        map.getLayer("entrance-pin-circle")
      ) {
        const hitEnt = map.queryRenderedFeatures(e.point, {
          layers: ["entrance-pin-circle"],
        });
        if (hitEnt.length > 0 && hitEnt[0].properties?.id) {
          setActiveEntranceId(String(hitEnt[0].properties.id));
        }
      }
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      if (!disposed) map.resize();
    });
    ro.observe(mapContainerRef.current);

    return () => {
      disposed = true;
      didInitialFitRef.current = false;
      window.removeEventListener("mouseup", handleWindowMouseUp);
      ro.disconnect();
      setMapLoaded(false);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // Fit initial bounds once map loads
  useEffect(() => {
    if (!mapLoaded || didInitialFitRef.current) return;
    didInitialFitRef.current = true;
    previewFitResetBounds(resetBounds, false);
  }, [mapLoaded, resetBounds, previewFitResetBounds]);

  // Sync existing cemetery sections & plots onto background layers for visual reference
  useEffect(() => {
    const map = mapRef.current;
    if (!mapLoaded || !isStyleReady(map) || !cemetery) return;

    const secFeatures = cemetery.sections
      .map((s) => {
        try {
          const parsed = JSON.parse(s.boundaryGeoJson) as GeoJsonPolygon;
          if (
            parsed?.type === "Polygon" &&
            Array.isArray(parsed.coordinates?.[0]) &&
            parsed.coordinates[0].length >= 4
          ) {
            return {
              type: "Feature" as const,
              properties: { color: s.color },
              geometry: parsed,
            };
          }
        } catch {
          // Ignore malformed section boundary
        }
        return null;
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);

    const plotFeatures = cemetery.plots
      .map((p) => {
        try {
          const parsed = JSON.parse(p.geometryGeoJson) as GeoJsonPolygon;
          return {
            type: "Feature" as const,
            properties: { id: p.id },
            geometry: parsed,
          };
        } catch {
          return null;
        }
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);

    (
      map.getSource("existing-sections-source") as GeoJSONSource | undefined
    )?.setData({
      type: "FeatureCollection",
      features: secFeatures,
    });
    (
      map.getSource("existing-plots-source") as GeoJSONSource | undefined
    )?.setData({
      type: "FeatureCollection",
      features: plotFeatures,
    });
  }, [cemetery, mapLoaded]);

  // Sync live Reset View box, spotlight mask, 4 corner handles & Entrance pin into MapLibre
  useEffect(() => {
    const map = mapRef.current;
    if (!mapLoaded || !isStyleReady(map)) return;

    const { swLat, swLng, neLat, neLng } = resetBounds;
    const boxRing: LngLatTuple[] = [
      [swLng, swLat],
      [neLng, swLat],
      [neLng, neLat],
      [swLng, neLat],
      [swLng, swLat],
    ];

    const worldOuterRing: LngLatTuple[] = [
      [-179.9, -85],
      [179.9, -85],
      [179.9, 85],
      [-179.9, 85],
      [-179.9, -85],
    ];
    const holeRing: LngLatTuple[] = [
      [swLng, swLat],
      [swLng, neLat],
      [neLng, neLat],
      [neLng, swLat],
      [swLng, swLat],
    ];

    (map.getSource("reset-mask-source") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "Polygon",
            coordinates: [worldOuterRing, holeRing],
          },
        },
      ],
    });

    (map.getSource("reset-box-source") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "Polygon",
            coordinates: [boxRing],
          },
        },
      ],
    });

    const corners: Array<{ corner: CornerKey; coords: LngLatTuple }> = [
      { corner: "SW", coords: [swLng, swLat] },
      { corner: "SE", coords: [neLng, swLat] },
      { corner: "NE", coords: [neLng, neLat] },
      { corner: "NW", coords: [swLng, neLat] },
    ];

    (
      map.getSource("reset-handles-source") as GeoJSONSource | undefined
    )?.setData({
      type: "FeatureCollection",
      features: corners.map((c) => ({
        type: "Feature",
        properties: { corner: c.corner },
        geometry: {
          type: "Point",
          coordinates: c.coords,
        },
      })),
    });

    (
      map.getSource("entrance-pin-source") as GeoJSONSource | undefined
    )?.setData({
      type: "FeatureCollection",
      features: entrances.map((ent, idx) => ({
        type: "Feature",
        properties: {
          id: ent.id,
          label: ent.name.trim() || `Entrance ${idx + 1}`,
          active:
            ent.id === activeEntranceId &&
            (mapMode === "MOVE_ENTRANCE" || entrances.length > 1),
        },
        geometry: {
          type: "Point",
          coordinates: [ent.lng, ent.lat],
        },
      })),
    });
  }, [resetBounds, entrances, activeEntranceId, mapMode, mapLoaded]);

  // Action: Capture current visible map viewport as the Reset View area
  const handleCaptureCurrentViewport = () => {
    const map = mapRef.current;
    if (!map) return;
    const b = map.getBounds();
    const spanLat = b.getNorth() - b.getSouth();
    const spanLng = b.getEast() - b.getWest();
    // Inset slightly (6%) so the 4 draggable handles sit comfortably inside the screen
    // and `fitBounds` padding reproduces the exact current camera view.
    const insetLat = spanLat * 0.06;
    const insetLng = spanLng * 0.06;
    const captured = normalizeBox(
      b.getSouth() + insetLat,
      b.getWest() + insetLng,
      b.getNorth() - insetLat,
      b.getEast() - insetLng
    );
    setResetBounds(captured);
    setDefaultZoom(Number(map.getZoom().toFixed(2)));
    // If all entrance pins are far outside the current area (> 2 miles away), relocate primary entrance here
    const cLat = (captured.swLat + captured.neLat) / 2;
    const cLng = (captured.swLng + captured.neLng) / 2;
    const anyNear = entrances.some(
      (ent) =>
        Math.abs(ent.lat - cLat) <= 0.03 && Math.abs(ent.lng - cLng) <= 0.03
    );
    if (!anyNear) {
      const relocated: CemeteryEntrance = {
        id: "ent-main",
        name: "Main Entrance",
        shortLabel: "Main Entrance",
        lat: Number(captured.swLat.toFixed(7)),
        lng: Number(cLng.toFixed(7)),
        laneLat: Number(captured.swLat.toFixed(7)),
      };
      setEntrances([relocated]);
      setActiveEntranceId(relocated.id);
    }
    setMapMode("BROWSE");
    markDirty();
  };

  // Action: Fit Reset View box around existing mapped sections & plots
  const handleFitMappedPlots = () => {
    if (!cemetery || (cemetery.plots.length === 0 && cemetery.sections.length === 0)) {
      return;
    }
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    const extend = (lng: number, lat: number) => {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    };

    for (const sec of cemetery.sections) {
      try {
        const poly = JSON.parse(sec.boundaryGeoJson) as GeoJsonPolygon;
        for (const pt of poly.coordinates?.[0] || []) {
          extend(pt[0], pt[1]);
        }
      } catch {
        // Ignore
      }
    }
    for (const p of cemetery.plots) {
      extend(p.lng, p.lat);
    }

    if (!Number.isFinite(minLat) || !Number.isFinite(minLng)) return;

    const midLat = (minLat + maxLat) / 2;
    const midLng = (minLng + maxLng) / 2;
    for (const ent of entrances) {
      if (
        Math.abs(ent.lat - midLat) < 0.03 &&
        Math.abs(ent.lng - midLng) < 0.03
      ) {
        extend(ent.lng, ent.lat);
      }
    }

    const paddedSw = offsetLngLatByFeet(minLng, minLat, -35, -35);
    const paddedNe = offsetLngLatByFeet(maxLng, maxLat, 35, 35);
    const fitted = normalizeBox(
      paddedSw[1],
      paddedSw[0],
      paddedNe[1],
      paddedNe[0]
    );
    setResetBounds(fitted);
    markDirty();
    previewFitResetBounds(fitted, true);
  };

  // Action: Search address / cemetery name / coordinates
  const handleSearchLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = geoQuery.trim();
    if (q.length < 2) return;
    setSearchingGeo(true);
    setGeoError(null);
    setGeoResults([]);
    try {
      const res = await fetch(
        `/api/cemetery/geocode?q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        setGeoError(data.error || "Location lookup failed.");
        return;
      }
      const list = (data.results || []) as GeocodeSearchCandidate[];
      setGeoResults(list);
      if (list.length === 0) {
        setGeoError(
          "No matching locations found. Try adding city/state or enter GPS coordinates (lat, lng)."
        );
      }
    } catch {
      setGeoError("Network error while searching for location.");
    } finally {
      setSearchingGeo(false);
    }
  };

  const handleApplyGeocodeCandidate = (cand: GeocodeSearchCandidate) => {
    const nextBox =
      cand.bbox ?? defaultParcelBoundsAroundPoint(cand.lng, cand.lat, 280, 260);
    setResetBounds(nextBox);
    setDefaultZoom(18.4);

    // Initialize a clean Main Entrance pin at the southern entrance edge of the newly selected location
    const cLng = Number(((nextBox.swLng + nextBox.neLng) / 2).toFixed(7));
    const cSouthLat = Number(nextBox.swLat.toFixed(7));
    const mainEnt: CemeteryEntrance = {
      id: "ent-main",
      name: "Main Entrance",
      shortLabel: "Main Entrance",
      lat: cSouthLat,
      lng: cLng,
      laneLat: cSouthLat,
    };
    setEntrances([mainEnt]);
    setActiveEntranceId(mainEnt.id);

    if (cand.address) setAddress(cand.address);
    if (cand.city) setCity(cand.city);
    if (cand.state) setStateCode(cand.state);
    if (cand.zip) setZip(cand.zip);

    setGeoResults([]);
    markDirty();
    previewFitResetBounds(nextBox, true);
  };

  const handleUseDeviceGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError("Browser geolocation is not available on this device.");
      return;
    }
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(7));
        const lng = Number(pos.coords.longitude.toFixed(7));
        const nextBox = defaultParcelBoundsAroundPoint(lng, lat, 260, 240);
        setResetBounds(nextBox);
        const southLat = Number(nextBox.swLat.toFixed(7));
        const mainEnt: CemeteryEntrance = {
          id: "ent-main",
          name: "Main Entrance",
          shortLabel: "Main Entrance",
          lat: southLat,
          lng,
          laneLat: southLat,
        };
        setEntrances([mainEnt]);
        setActiveEntranceId(mainEnt.id);
        markDirty();
        previewFitResetBounds(nextBox, true);
      },
      () => {
        setGeoError(
          "Unable to read device GPS location. Check browser location permissions or search by address."
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSaveConfiguration = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isAdmin) return;
    if (!name.trim()) {
      setSaveError("Cemetery Name is required.");
      return;
    }
    if (entrances.length === 0) {
      setSaveError("Please add at least one cemetery entrance pin.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    const cleanedEntrances = entrances.map((ent, idx) => {
      const cleanName = ent.name.trim() || `Entrance ${idx + 1}`;
      return {
        ...ent,
        id: ent.id || `ent-${idx + 1}`,
        name: cleanName,
        shortLabel: cleanName,
      };
    });
    const primaryEnt = cleanedEntrances[0];

    try {
      const res = await fetch("/api/cemetery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          address: address.trim() || null,
          city: city.trim() || null,
          state: stateCode.trim() || null,
          zip: zip.trim() || null,
          hours: hours.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          centerLat: boxMetrics.centerLat,
          centerLng: boxMetrics.centerLng,
          defaultZoom: Number(liveZoom || defaultZoom),
          boundsSwLat: resetBounds.swLat,
          boundsSwLng: resetBounds.swLng,
          boundsNeLat: resetBounds.neLat,
          boundsNeLng: resetBounds.neLng,
          entranceLat: primaryEnt.lat,
          entranceLng: primaryEnt.lng,
          entranceLabel: primaryEnt.name,
          entrances: cleanedEntrances,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setSaveError(payload.error || "Failed to save site configuration.");
        return;
      }

      setCemetery((prev) => (prev ? { ...prev, ...payload } : prev));
      setIsDirty(false);
      setSaveSuccess(
        "Site configuration saved. Both the GIS Admin map and Public Visitor Portal now default to this cemetery location and Reset View area."
      );
      if (typeof document !== "undefined") {
        document.title = `Site Configuration — ${payload.name}`;
      }
    } catch {
      setSaveError("Network error while saving site configuration.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelConfiguration = () => {
    if (cemetery) {
      setName(cemetery.name || "");
      setDescription(cemetery.description || "");
      setAddress(cemetery.address || "");
      setCity(cemetery.city || "");
      setStateCode(cemetery.state || "");
      setZip(cemetery.zip || "");
      setHours(cemetery.hours || "");
      setPhone(cemetery.phone || "");
      setEmail(cemetery.email || "");
      setDefaultZoom(cemetery.defaultZoom || 18.4);
      const savedEnts = resolveCemeteryEntrances(cemetery);
      setEntrances(savedEnts);
      setActiveEntranceId(savedEnts[0]?.id || null);
      setResetBounds(computeInitialEditorBounds(cemetery));
    }
    setIsDirty(false);
    setSaveError(null);
    setSaveSuccess(null);
    setGeoResults([]);
    setGeoError(null);
    setMapMode("BROWSE");
    router.push("/adminpanel");
  };

  if (loading) {
    return (
      <div className="h-dvh w-full bg-slate-950 flex items-center justify-center text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <Compass className="w-8 h-8 text-cyan-400 animate-spin" />
          <p className="text-sm font-medium">Loading Site Configuration...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Header */}
      <header className="min-h-14 py-2 shrink-0 border-b border-slate-800 bg-slate-950/95 px-2.5 sm:px-3.5 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
          <Link
            href="/adminpanel"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="hidden sm:inline">Back to GIS Map</span>
            <span className="sm:hidden">Back</span>
          </Link>

          <div className="hidden md:flex w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-500 items-center justify-center text-slate-950 shadow shrink-0">
            <Settings className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-xs sm:text-sm font-bold text-white truncate">
                Site & Cemetery Configuration
              </h1>
              {isDirty && (
                <span className="hidden lg:inline-flex shrink-0 items-center rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Unsaved Changes
                </span>
              )}
            </div>
            <p className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">
              Configure cemetery profile, location, entrance gates & default Reset
              View map bounds
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 whitespace-nowrap">
          <button
            type="button"
            onClick={() => previewFitResetBounds(resetBounds, true)}
            className="hidden lg:inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition cursor-pointer"
            title="Preview how Reset View will frame the map"
          >
            <Maximize2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="hidden xl:inline">Test Reset View</span>
          </button>

          <Link
            href="/"
            className="hidden xl:inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition"
          >
            <span>Visitor Site</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </Link>

          <button
            type="button"
            disabled={saving}
            onClick={handleCancelConfiguration}
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-55 border border-slate-700/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={!isAdmin || saving}
            onClick={() => handleSaveConfiguration()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-55 text-slate-950 font-semibold px-3.5 py-1.5 text-xs shadow-lg transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save Configuration"}</span>
          </button>
        </div>
      </header>

      {/* Main Split Configuration Studio */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Settings Form Panel */}
        <aside className="w-full lg:w-[440px] xl:w-[470px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-950 overflow-y-auto max-h-[48dvh] lg:max-h-none p-4 space-y-4 text-xs">
          {!isAdmin && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-3 text-[11px] text-amber-200">
              You are signed in as <strong>{currentUser.role}</strong>. Viewing
              configuration is enabled, while saving site-wide settings requires
              an <strong>ADMIN</strong> account.
            </div>
          )}

          {saveSuccess && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/45 p-3 text-[11.5px] text-emerald-200 flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{saveSuccess}</span>
            </div>
          )}

          {saveError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/45 p-3 text-[11.5px] text-rose-200">
              {saveError}
            </div>
          )}

          {/* 1. Location Lookup / Jump to Cemetery */}
          <section className="rounded-2xl bg-slate-900/75 border border-slate-800 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5" />
                <span>1. Locate Cemetery on Satellite Map</span>
              </div>
              <button
                type="button"
                onClick={handleUseDeviceGps}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[11px] text-slate-200 transition cursor-pointer"
                title="Center on your device's current GPS coordinates"
              >
                <LocateFixed className="w-3 h-3 text-cyan-400" />
                <span>My GPS</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Search any cemetery name, street address, city/state, or{" "}
              <code className="text-slate-300">lat, lng</code> to relocate the
              map and initialize a fresh Reset View area.
            </p>

            <form onSubmit={handleSearchLocation} className="flex gap-1.5">
              <input
                type="text"
                value={geoQuery}
                onChange={(e) => setGeoQuery(e.target.value)}
                placeholder="e.g. Sample Memorial Cemetery, Anytown"
                className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={searchingGeo}
                className="shrink-0 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold px-3.5 py-2 text-xs transition cursor-pointer"
              >
                {searchingGeo ? "Finding..." : "Find"}
              </button>
            </form>

            {geoError && (
              <div className="rounded-lg bg-rose-500/15 border border-rose-500/35 px-2.5 py-1.5 text-[11px] text-rose-200">
                {geoError}
              </div>
            )}

            {geoResults.length > 0 && (
              <div className="rounded-xl bg-slate-950 border border-cyan-500/35 divide-y divide-slate-800/90 overflow-hidden">
                {geoResults.map((cand, idx) => (
                  <button
                    key={`${cand.lat}-${cand.lng}-${idx}`}
                    type="button"
                    onClick={() => handleApplyGeocodeCandidate(cand)}
                    className="w-full text-left px-3 py-2 hover:bg-cyan-500/15 transition flex items-start justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-white truncate">
                        {cand.label}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-400">
                        {cand.lat.toFixed(5)}°, {cand.lng.toFixed(5)}°
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-cyan-500/20 border border-cyan-400/40 px-2 py-0.5 text-[10.5px] font-semibold text-cyan-200">
                      Select
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 2. Reset View Map Area Framing */}
          <section className="rounded-2xl bg-slate-900/75 border border-cyan-500/35 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                <Frame className="w-3.5 h-3.5" />
                <span>2. Default &ldquo;Reset View&rdquo; Map Area</span>
              </div>
              <span className="font-mono text-[10.5px] text-cyan-200 bg-cyan-500/15 border border-cyan-400/30 rounded-md px-2 py-0.5">
                {boxMetrics.widthFt.toLocaleString()} ×{" "}
                {boxMetrics.heightFt.toLocaleString()} ft (~{boxMetrics.acres}{" "}
                ac)
              </span>
            </div>

            <p className="text-[11px] text-slate-300 leading-relaxed">
              The highlighted cyan rectangle on the map is the exact area shown
              on initial load and whenever anyone clicks{" "}
              <strong className="text-white">Reset View</strong>. Drag any of
              its <strong className="text-cyan-300">4 corner handles</strong>,
              draw a new box, or capture your current map view:
            </p>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setMapMode((m) =>
                    m === "DRAW_BOUNDS" ? "BROWSE" : "DRAW_BOUNDS"
                  )
                }
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  mapMode === "DRAW_BOUNDS"
                    ? "bg-cyan-400 text-slate-950 border-cyan-300 shadow"
                    : "bg-slate-950 hover:bg-slate-800 border-slate-700 text-cyan-200"
                }`}
              >
                <Crop className="w-3.5 h-3.5" />
                <span>
                  {mapMode === "DRAW_BOUNDS"
                    ? "Drawing Area..."
                    : "Draw Area on Map"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCaptureCurrentViewport}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 px-2.5 py-2 text-xs font-semibold text-emerald-300 transition cursor-pointer"
                title="Set the Reset View box to match what is currently visible on the map"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Use Current View</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              {cemetery &&
                (cemetery.plots.length > 0 || cemetery.sections.length > 0) && (
                  <button
                    type="button"
                    onClick={handleFitMappedPlots}
                    className="text-[11px] text-cyan-300 hover:text-cyan-200 hover:underline cursor-pointer"
                  >
                    Fit around mapped sections/plots ({cemetery.plots.length})
                  </button>
                )}

              <button
                type="button"
                onClick={() => setShowNumericCoords((v) => !v)}
                className="ml-auto text-[11px] text-slate-400 hover:text-slate-200 hover:underline cursor-pointer"
              >
                {showNumericCoords
                  ? "Hide exact GPS bounds"
                  : "Edit exact GPS bounds"}
              </button>
            </div>

            {showNumericCoords && (
              <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-1">
                      SW Corner Latitude
                    </label>
                    <input
                      type="number"
                      step="0.00001"
                      value={resetBounds.swLat}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setResetBounds((b) => ({ ...b, swLat: val }));
                          markDirty();
                        }
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-1">
                      SW Corner Longitude
                    </label>
                    <input
                      type="number"
                      step="0.00001"
                      value={resetBounds.swLng}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setResetBounds((b) => ({ ...b, swLng: val }));
                          markDirty();
                        }
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-1">
                      NE Corner Latitude
                    </label>
                    <input
                      type="number"
                      step="0.00001"
                      value={resetBounds.neLat}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setResetBounds((b) => ({ ...b, neLat: val }));
                          markDirty();
                        }
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-1">
                      NE Corner Longitude
                    </label>
                    <input
                      type="number"
                      step="0.00001"
                      value={resetBounds.neLng}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setResetBounds((b) => ({ ...b, neLng: val }));
                          markDirty();
                        }
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </div>
                </div>
                <div className="text-[10.5px] font-mono text-slate-400 pt-1 border-t border-slate-800">
                  Computed Center: {boxMetrics.centerLat.toFixed(6)}°,{" "}
                  {boxMetrics.centerLng.toFixed(6)}°
                </div>
              </div>
            )}

            {distantExistingPlotsCount > 0 && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 p-2.5 text-[11px] text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong>{distantExistingPlotsCount}</strong> existing plots
                  are located at your previous cemetery coordinates. After
                  saving this new location, you can clear old starter sections
                  from <strong>Sections → Clear All Sections & Plots</strong> in
                  the GIS workspace.
                </span>
              </div>
            )}
          </section>

          {/* 3. Multiple Cemetery Entrances (Walk-to-Plot Gates) */}
          <section className="rounded-2xl bg-slate-900/75 border border-slate-800 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>3. Cemetery Entrances ({entrances.length})</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setMapMode((m) =>
                    m === "ADD_ENTRANCE" ? "BROWSE" : "ADD_ENTRANCE"
                  )
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  mapMode === "ADD_ENTRANCE"
                    ? "bg-emerald-400 text-slate-950 border-emerald-300 shadow"
                    : "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300"
                }`}
              >
                <Plus className="w-3 h-3" />
                <span>
                  {mapMode === "ADD_ENTRANCE"
                    ? "Click Map to Drop Pin..."
                    : "Add Entrance Pin"}
                </span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Pin and name every gate or driveway entrance. Walk-to-Plot
              directions automatically route visitors from the closest entrance
              gate. You can also drag any green pin directly on the map.
            </p>

            <div className="space-y-2">
              {entrances.map((ent, idx) => {
                const isSelected = ent.id === activeEntranceId;
                const isMovingThis =
                  isSelected && mapMode === "MOVE_ENTRANCE";
                const showCoords = expandedEntranceCoordsId === ent.id;

                return (
                  <div
                    key={ent.id}
                    onClick={() => setActiveEntranceId(ent.id)}
                    className={`rounded-xl border p-2.5 space-y-2 transition ${
                      isSelected
                        ? "bg-slate-950/95 border-emerald-400/55"
                        : "bg-slate-950/60 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10.5px] font-bold shrink-0 ${
                          isSelected
                            ? "bg-amber-400 text-slate-950"
                            : "bg-emerald-500/25 text-emerald-300 border border-emerald-500/40"
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <input
                        type="text"
                        value={ent.name}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setEntrances((prev) =>
                            prev.map((item) =>
                              item.id === ent.id
                                ? {
                                    ...item,
                                    name: nextVal,
                                    shortLabel: nextVal,
                                  }
                                : item
                            )
                          );
                          markDirty();
                        }}
                        placeholder={`e.g. North Gate (Main St)`}
                        className="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700/90 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                      />

                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setActiveEntranceId(ent.id);
                          setMapMode(
                            isMovingThis ? "BROWSE" : "MOVE_ENTRANCE"
                          );
                        }}
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition cursor-pointer ${
                          isMovingThis
                            ? "bg-amber-400 text-slate-950 border-amber-300"
                            : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
                        }`}
                        title="Click a new spot on the map for this entrance"
                      >
                        {isMovingThis ? "Click Map..." : "Move Pin"}
                      </button>

                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setActiveEntranceId(ent.id);
                          mapRef.current?.flyTo({
                            center: [ent.lng, ent.lat],
                            zoom: Math.max(mapRef.current.getZoom(), 19.2),
                            duration: 550,
                          });
                        }}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-emerald-400 transition cursor-pointer shrink-0"
                        title="Center map on this entrance pin"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={entrances.length <= 1}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (entrances.length <= 1) return;
                          setEntrances((prev) => {
                            const next = prev.filter(
                              (item) => item.id !== ent.id
                            );
                            if (activeEntranceId === ent.id) {
                              setActiveEntranceId(next[0]?.id || null);
                            }
                            return next;
                          });
                          if (isMovingThis) setMapMode("BROWSE");
                          markDirty();
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-900 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer shrink-0"
                        title={
                          entrances.length <= 1
                            ? "At least one entrance is required"
                            : "Remove entrance"
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[10.5px] text-slate-400 pl-7">
                      <span className="font-mono">
                        {ent.lat.toFixed(6)}°, {ent.lng.toFixed(6)}°
                      </span>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setExpandedEntranceCoordsId((cur) =>
                            cur === ent.id ? null : ent.id
                          );
                        }}
                        className="text-slate-400 hover:text-slate-200 hover:underline cursor-pointer"
                      >
                        {showCoords ? "Hide GPS" : "Edit GPS"}
                      </button>
                    </div>

                    {showCoords && (
                      <div className="grid grid-cols-2 gap-2 pl-7 pt-0.5">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-0.5">
                            Latitude
                          </label>
                          <input
                            type="number"
                            step="0.00001"
                            value={ent.lat}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (Number.isFinite(val)) {
                                setEntrances((prev) =>
                                  prev.map((item) =>
                                    item.id === ent.id
                                      ? {
                                          id: item.id,
                                          name: item.name,
                                          shortLabel: item.name,
                                          lat: val,
                                          lng: item.lng,
                                          laneLat: val,
                                        }
                                      : item
                                  )
                                );
                                markDirty();
                              }
                            }}
                            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-[11px] text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-0.5">
                            Longitude
                          </label>
                          <input
                            type="number"
                            step="0.00001"
                            value={ent.lng}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (Number.isFinite(val)) {
                                setEntrances((prev) =>
                                  prev.map((item) =>
                                    item.id === ent.id
                                      ? {
                                          id: item.id,
                                          name: item.name,
                                          shortLabel: item.name,
                                          lat: item.lat,
                                          lng: val,
                                          laneLat: item.lat,
                                        }
                                      : item
                                  )
                                );
                                markDirty();
                              }
                            }}
                            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-[11px] text-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Cemetery Identity & Visitor Contact Information */}
          <form
            onSubmit={handleSaveConfiguration}
            className="rounded-2xl bg-slate-900/75 border border-slate-800 p-3.5 space-y-3"
          >
            <div className="font-bold text-white flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-emerald-400" />
              <span>4. Cemetery Profile & Visitor Directory Info</span>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Cemetery Name *
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  markDirty();
                }}
                placeholder="e.g. Oakwood Memorial Cemetery"
                className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Street Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  markDirty();
                }}
                placeholder="e.g. 100 Memorial Drive"
                className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-3 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-6 gap-2">
              <div className="col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">
                  City
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    markDirty();
                  }}
                  placeholder="Anytown"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div className="col-span-1">
                <label className="block text-[11px] text-slate-400 mb-1">
                  State
                </label>
                <input
                  type="text"
                  value={stateCode}
                  onChange={(e) => {
                    setStateCode(e.target.value);
                    markDirty();
                  }}
                  placeholder="ST"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-2 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">
                  ZIP / Postal
                </label>
                <input
                  type="text"
                  value={zip}
                  onChange={(e) => {
                    setZip(e.target.value);
                    markDirty();
                  }}
                  placeholder="00000"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Office / Sexton Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    markDirty();
                  }}
                  placeholder="(555) 010-0100"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Public Contact Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    markDirty();
                  }}
                  placeholder="office@examplecemetery.org"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Visiting / Gate Hours (shown in Visitor Portal header)
              </label>
              <input
                type="text"
                value={hours}
                onChange={(e) => {
                  setHours(e.target.value);
                  markDirty();
                }}
                placeholder="e.g. Gate Open Dawn to Dusk"
                className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-3 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Description / Burial Guidelines
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  markDirty();
                }}
                placeholder="Optional overview, historical notes, or plot purchase guidelines..."
                className="w-full rounded-xl bg-slate-950 border border-slate-700/90 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={handleCancelConfiguration}
                className="rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-55 border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-200 hover:text-white transition cursor-pointer shrink-0"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={!isAdmin || saving}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-55 text-slate-950 font-semibold py-2.5 px-3 text-xs shadow-lg transition cursor-pointer"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>
                  {saving
                    ? "Saving Site Configuration..."
                    : "Save Cemetery & Reset View Settings"}
                </span>
              </button>
            </div>
          </form>
          {isAdmin && (
            <div className="px-4 pb-5">
              <BackupPanel />
            </div>
          )}
        </aside>

        {/* Right Interactive Satellite Map Bounds & Entrance Editor */}
        <main className="flex-1 relative min-w-0 min-h-0 bg-slate-950 select-none">
          <div ref={mapContainerRef} className="w-full h-full" />

          {/* Floating Map Mode Toolbar */}
          <div className="absolute top-3 left-3 right-3 sm:right-auto z-10 flex flex-col items-start gap-2 pointer-events-none">
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-900/92 border border-slate-700/75 p-1.5 shadow-xl backdrop-blur-md pointer-events-auto">
              <button
                type="button"
                onClick={() => setMapMode("BROWSE")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  mapMode === "BROWSE"
                    ? "bg-emerald-500 text-slate-950 font-semibold shadow-sm"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
                title="Pan/zoom map and drag any of the 4 cyan corner handles"
              >
                <MousePointer className="w-3.5 h-3.5" />
                <span>Adjust Handles</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMapMode((m) =>
                    m === "DRAW_BOUNDS" ? "BROWSE" : "DRAW_BOUNDS"
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  mapMode === "DRAW_BOUNDS"
                    ? "bg-cyan-400 text-slate-950 font-semibold shadow-sm"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
                title="Click and drag a box on the satellite map to set the Reset View area"
              >
                <Crop className="w-3.5 h-3.5" />
                <span>Draw Reset Box</span>
              </button>

              <button
                type="button"
                onClick={handleCaptureCurrentViewport}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition cursor-pointer"
                title="Snap Reset View box to your current map viewport"
              >
                <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
                <span>Use Current View</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMapMode((m) =>
                    m === "ADD_ENTRANCE" ? "BROWSE" : "ADD_ENTRANCE"
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  mapMode === "ADD_ENTRANCE"
                    ? "bg-emerald-400 text-slate-950 font-semibold shadow-sm"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
                title="Click on the map to add a new named cemetery entrance pin"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                <span>Add Entrance Pin</span>
              </button>

              <button
                type="button"
                onClick={() => previewFitResetBounds(resetBounds, true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition cursor-pointer"
                title="Animate camera to preview the Reset View framing"
              >
                <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>Preview Reset</span>
              </button>
            </div>

            {mapMode !== "BROWSE" && (
              <div className="pointer-events-auto max-w-md rounded-xl bg-cyan-950/92 border border-cyan-400/45 px-3 py-2 text-xs text-cyan-100 shadow-lg backdrop-blur-md flex items-center justify-between gap-3">
                <span>
                  {mapMode === "DRAW_BOUNDS" ? (
                    drawAnchorState ? (
                      <>
                        <strong>Draw Reset View Area:</strong> Move cursor and
                        click the opposite corner to finish framing the cemetery
                        grounds.
                      </>
                    ) : (
                      <>
                        <strong>Draw Reset View Area:</strong> Click and drag a
                        rectangle over the cemetery grounds (or click two
                        opposite corners).
                      </>
                    )
                  ) : mapMode === "ADD_ENTRANCE" ? (
                    <>
                      <strong>Add Entrance Pin:</strong> Click any gate or
                      driveway on the satellite map to drop a new entrance pin,
                      then name it in Section 3.
                    </>
                  ) : (
                    <>
                      <strong>
                        Move{" "}
                        {entrances.find((e) => e.id === activeEntranceId)
                          ?.name || "Entrance"}
                        :
                      </strong>{" "}
                      Click the new gate or driveway spot on the map.
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setMapMode("BROWSE")}
                  className="shrink-0 rounded-md bg-cyan-400/20 px-2 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/30 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {/* Bottom Map Legend & Live Coordinates Bar */}
          <div className="absolute bottom-8 left-3 max-w-[calc(100%-64px)] z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-slate-900/90 border border-slate-700/70 px-3 py-1.5 text-[11px] text-slate-300 shadow-lg backdrop-blur-md">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-2.5 rounded-xs border-2 border-dashed border-cyan-400 bg-cyan-400/15 inline-block" />
              <span>Reset View Default Area</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white inline-block" />
              <span>Entrance Gates ({entrances.length})</span>
            </div>
            <span className="hidden sm:inline text-slate-600">|</span>
            <span className="hidden sm:inline font-mono text-[10.5px] text-slate-400">
              Zoom {liveZoom}
              {cursorCoords
                ? ` • ${cursorCoords[1].toFixed(5)}°, ${cursorCoords[0].toFixed(5)}°`
                : ""}
            </span>
          </div>
        </main>
      </div>
    </div>
  );
}
