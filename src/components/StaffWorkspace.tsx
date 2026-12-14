"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  Compass,
  Download,
  ExternalLink,
  FolderKanban,
  Grid3X3,
  LogOut,
  MapPin,
  PanelLeftOpen,
  Pencil,
  Plus,
  PlusSquare,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import CemeteryMap, { MapToolMode } from "./CemeteryMap";
import GridGeneratorPanel, { GridDraftState } from "./GridGeneratorPanel";
import PlotInspector from "./PlotInspector";
import StaffAuthModal from "./StaffAuthModal";
import {
  buildWalkingRoute,
  computeSectionBoundaryFromPlots,
  createPlotPolygon,
  findOverlappingPlot,
  findOverlappingSection,
  generatePlotGrid,
  getConfiguredResetBounds,
  resolveCemeteryEntrances,
} from "@/lib/geo";
import {
  CemeteryOverview,
  PLOT_STATUS_META,
  PlotRecord,
  PlotStatus,
} from "@/lib/types";

type LeftPanelTab = "EXPLORE" | "SECTIONS" | "GRID";

const FULL_CSV_IMPORT_TEMPLATE = [
  "PlotNumber,Block,Row,Lot,Grave,Status,PlotType,Price,Capacity,MonumentType,Notes,WidthFt,LengthFt,RotationDeg,FirstName,MiddleName,LastName,MaidenName,Suffix,BirthDate,DeathDate,BurialDate,IntermentType,Veteran,VeteranBranch,FuneralHome,Epitaph,Obituary,IsPublic,DeedNumber,DeedOwner,OwnerPhone,OwnerEmail,OwnerAddress,PurchaseDate,PurchasePrice,DeedStatus,DeedNotes",
  'A-A-101-1,A,A,101,1,OCCUPIED,STANDARD,1200,2,"Polished Gray Granite","Corner marker verified",4,8.5,0,John,A.,Doe,,Jr.,1945-05-14,2024-02-19,2024-02-23,FULL_BURIAL,Yes,"U.S. Army","Example Memorial Chapel","Forever in our hearts","Sample memorial biography entry.",Yes,ROI-2024-1001,"Doe Family","(555) 010-0148","family@example.com","123 Main St, Anytown, US",2018-09-10,1200,ACTIVE,"Sample deed note"',
].join("\n");

const SECTION_COLOR_PRESETS = [
  "#10b981",
  "#3b82f6",
  "#6366f1",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
];

interface StaffWorkspaceProps {
  currentUser: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
}

export default function StaffWorkspace({ currentUser }: StaffWorkspaceProps) {
  const router = useRouter();
  const [cemetery, setCemetery] = useState<CemeteryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [leftTab, setLeftTab] = useState<LeftPanelTab>("EXPLORE");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [toolMode, setToolMode] = useState<MapToolMode>("SELECT");
  const [showStaffModal, setShowStaffModal] = useState(false);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<PlotStatus | "ALL" | "VETERAN">(
    "ALL"
  );
  const [sectionFilter, setSectionFilter] = useState<string>("ALL");

  // Selection, camera & walking route state
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  const [flyToTarget, setFlyToTarget] = useState<{
    lng: number;
    lat: number;
    zoom?: number;
    ts: number;
  } | null>(null);
  const [walkRoutePlotId, setWalkRoutePlotId] = useState<string | null>(null);

  // Single-plot quick placement modal
  const [singlePlotCoords, setSinglePlotCoords] = useState<
    [number, number] | null
  >(null);
  const [singleSectionId, setSingleSectionId] = useState("");
  const [singlePlotNumber, setSinglePlotNumber] = useState("");
  const [singleRowLabel, setSingleRowLabel] = useState("A");
  const [singlePrice, setSinglePrice] = useState(900);
  const [singleWidthFt, setSingleWidthFt] = useState(4.0);
  const [singleLengthFt, setSingleLengthFt] = useState(8.5);
  const [singleRotationDeg, setSingleRotationDeg] = useState(0);
  const [singlePlotError, setSinglePlotError] = useState<string | null>(null);
  const [creatingSingle, setCreatingSingle] = useState(false);
  const [movePlotError, setMovePlotError] = useState<string | null>(null);

  // Create & Edit Section state (Sections panel)
  const [showCreateSection, setShowCreateSection] = useState(false);
  const [newSecName, setNewSecName] = useState("");
  const [newSecCode, setNewSecCode] = useState("");
  const [newSecColor, setNewSecColor] = useState("#10b981");
  const [newSecDescription, setNewSecDescription] = useState("");
  const [creatingSection, setCreatingSection] = useState(false);
  const [sectionFormError, setSectionFormError] = useState<string | null>(null);

  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editSecName, setEditSecName] = useState("");
  const [editSecCode, setEditSecCode] = useState("");
  const [editSecColor, setEditSecColor] = useState("#10b981");
  const [editSecDescription, setEditSecDescription] = useState("");
  const [savingSection, setSavingSection] = useState(false);
  const [editSectionError, setEditSectionError] = useState<string | null>(null);

  // CSV Burial Roster Import modal state
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvText, setCsvText] = useState(FULL_CSV_IMPORT_TEMPLATE);
  const [importingCsv, setImportingCsv] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Batch Plot & Row Grid Generator state
  const [gridDraft, setGridDraft] = useState<GridDraftState>({
    sectionMode: "NEW",
    sectionId: "",
    sectionName: "Section E — West Addition",
    sectionCode: "E",
    sectionColor: "#14b8a6",
    sectionDescription: "",
    hasOrigin: false,
    originLng: -98.5795,
    originLat: 39.8283,
    bearingDeg: 0,
    rows: 4,
    cols: 8,
    widthFt: 4.0,
    lengthFt: 8.5,
    colGapFt: 0.5,
    rowGapFt: 3.5,
    rowLabelStyle: "ALPHA",
    rowStartNumber: 1,
    plotStartNumber: 1,
    numberingDirection: "LEFT_TO_RIGHT",
    plotsPerLot: 4,
    lotStartNumber: 401,
    plotType: "STANDARD",
    defaultStatus: "AVAILABLE",
    defaultPrice: 1200,
    capacity: 2,
  });
  const [committingGrid, setCommittingGrid] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);

  const fetchCemetery = useCallback(async () => {
    try {
      const res = await fetch("/api/cemetery", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as CemeteryOverview;
        setCemetery(data);
        if (data?.name && typeof document !== "undefined") {
          document.title = `${data.name} — GIS Admin`;
        }
        setGridDraft((prev) =>
          prev.hasOrigin
            ? prev
            : {
                ...prev,
                originLng: data.centerLng,
                originLat: data.centerLat,
              }
        );
        if (data.sections.length > 0 && !singleSectionId) {
          setSingleSectionId(data.sections[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [singleSectionId]);

  useEffect(() => {
    fetchCemetery();
  }, [fetchCemetery]);

  // Filtered plots & matched set for live map highlighting
  const { filteredPlots, matchedPlotIds } = useMemo(() => {
    if (!cemetery) {
      return { filteredPlots: [], matchedPlotIds: null };
    }
    const q = searchQuery.trim().toLowerCase();
    const hasFilter =
      q.length > 0 || statusFilter !== "ALL" || sectionFilter !== "ALL";

    const matches = cemetery.plots.filter((p) => {
      if (sectionFilter !== "ALL" && p.sectionId !== sectionFilter) {
        return false;
      }
      if (statusFilter === "VETERAN") {
        if (!p.interments.some((i) => i.isVeteran)) return false;
      } else if (statusFilter !== "ALL" && p.status !== statusFilter) {
        return false;
      }
      if (!q) return true;

      const haystacks = [
        p.plotNumber,
        p.section?.name,
        p.section?.code,
        `row ${p.rowLabel}`,
        p.lotNumber ? `lot ${p.lotNumber}` : "",
        ...p.interments.map(
          (i) =>
            `${i.firstName} ${i.middleName || ""} ${i.lastName} ${i.maidenName || ""} ${i.veteranBranch || ""}`
        ),
        ...p.deeds.map((d) => `${d.ownerName} ${d.deedNumber}`),
      ]
        .join(" ")
        .toLowerCase();

      return haystacks.includes(q);
    });

    return {
      filteredPlots: matches,
      matchedPlotIds: hasFilter ? new Set(matches.map((m) => m.id)) : null,
    };
  }, [cemetery, searchQuery, statusFilter, sectionFilter]);

  const selectedPlot = useMemo(
    () => cemetery?.plots.find((p) => p.id === selectedPlotId) || null,
    [cemetery, selectedPlotId]
  );

  // Live Ghost Preview & real-time overlap validation for Plot Generator
  const { previewGrid, previewOverlapError } = useMemo(() => {
    if (leftTab !== "GRID" || !gridDraft.hasOrigin) {
      return { previewGrid: null, previewOverlapError: null as string | null };
    }
    const generated = generatePlotGrid(gridDraft);

    let overlapError: string | null = null;
    if (cemetery) {
      const otherSections =
        gridDraft.sectionMode === "EXISTING" && gridDraft.sectionId
          ? cemetery.sections.filter((s) => s.id !== gridDraft.sectionId)
          : cemetery.sections;

      let projectedBoundary = generated.boundary;
      if (gridDraft.sectionMode === "EXISTING" && gridDraft.sectionId) {
        const existingSectionPlots = cemetery.plots.filter(
          (p) => p.sectionId === gridDraft.sectionId
        );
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
        overlapError = `This plot section overlaps existing section "${sectionConflict.name}" (${sectionConflict.code}). Move the plot section or adjust rows/columns.`;
      } else {
        for (const p of generated.plots) {
          const plotConflict = findOverlappingPlot(
            p.geometry,
            cemetery.plots,
            { lng: p.lng, lat: p.lat }
          );
          if (plotConflict) {
            overlapError = `Generated plot ${p.plotNumber} overlaps existing Plot ${plotConflict.plotNumber}. Move the plot section or adjust rows/columns.`;
            break;
          }
        }
      }
    }

    return {
      previewGrid: {
        plots: generated.plots,
        boundary: gridDraft.sectionMode === "NEW" ? generated.boundary : null,
        origin: [gridDraft.originLng, gridDraft.originLat] as [number, number],
        hasOverlap: Boolean(overlapError),
      },
      previewOverlapError: overlapError,
    };
  }, [leftTab, gridDraft, cemetery]);

  const activeEntrances = useMemo(
    () => (cemetery ? resolveCemeteryEntrances(cemetery) : []),
    [cemetery]
  );

  const configuredResetBounds = useMemo(
    () => (cemetery ? getConfiguredResetBounds(cemetery) : null),
    [cemetery]
  );

  // Walking route from closest entrance to selected plot
  const walkingRoute = useMemo(() => {
    if (!cemetery || !walkRoutePlotId) return null;
    const target = cemetery.plots.find((p) => p.id === walkRoutePlotId);
    if (!target) return null;
    const built = buildWalkingRoute(
      target.lng,
      target.lat,
      target.section?.name,
      target.rowLabel,
      target.plotNumber,
      {
        targetPlot: target,
        allPlots: cemetery.plots,
        entrances: activeEntrances,
      }
    );
    return {
      ...built,
      targetPlot: target,
    };
  }, [cemetery, walkRoutePlotId, activeEntrances]);

  // KPI summary metrics
  const kpis = useMemo(() => {
    const plots = cemetery?.plots || [];
    let available = 0;
    let reserved = 0;
    let occupied = 0;
    let availableValue = 0;
    for (const p of plots) {
      if (p.status === "AVAILABLE") {
        available++;
        availableValue += p.price;
      } else if (p.status === "RESERVED") {
        reserved++;
      } else if (p.status === "OCCUPIED") {
        occupied++;
      }
    }
    return {
      total: plots.length,
      available,
      reserved,
      occupied,
      availableValue,
    };
  }, [cemetery]);

  // Map Callbacks
  const handlePickGridOrigin = useCallback((lng: number, lat: number) => {
    setIsSidebarCollapsed(false);
    setLeftTab("GRID");
    setGridError(null);
    setGridDraft((prev) => ({
      ...prev,
      originLng: lng,
      originLat: lat,
      hasOrigin: true,
    }));
    setToolMode("SELECT");
  }, []);

  const handleDragGridOrigin = useCallback((lng: number, lat: number) => {
    setGridError(null);
    setGridDraft((prev) => ({
      ...prev,
      originLng: lng,
      originLat: lat,
      hasOrigin: true,
    }));
  }, []);

  const handleCompleteBaseline = useCallback(
    (
      startLng: number,
      startLat: number,
      _endLng: number,
      _endLat: number,
      bearingDeg: number,
      distanceFt: number
    ) => {
      setIsSidebarCollapsed(false);
      setLeftTab("GRID");
      setGridError(null);
      setGridDraft((prev) => {
        const step = prev.widthFt + prev.colGapFt;
        const suggestedCols = Math.max(
          1,
          Math.min(80, Math.round(distanceFt / step))
        );
        return {
          ...prev,
          originLng: startLng,
          originLat: startLat,
          bearingDeg,
          cols: suggestedCols,
          hasOrigin: true,
        };
      });
      setToolMode("SELECT");
    },
    []
  );

  const applySinglePlotSectionDefaults = useCallback(
    (sectionId: string) => {
      if (!cemetery) return;
      const sec =
        cemetery.sections.find((s) => s.id === sectionId) ||
        cemetery.sections[0];
      if (!sec) return;
      const secPlots = cemetery.plots.filter((p) => p.sectionId === sec.id);
      const refPlot = secPlots[secPlots.length - 1];
      setSingleSectionId(sec.id);
      setSinglePlotNumber(
        `${sec.code}-${refPlot?.rowLabel || "A"}-${String(secPlots.length + 1).padStart(2, "0")}`
      );
      setSingleRowLabel(refPlot?.rowLabel || "A");
      setSinglePrice(refPlot?.price ?? 900);
      setSingleWidthFt(refPlot?.widthFt ?? 4.0);
      setSingleLengthFt(refPlot?.lengthFt ?? 8.5);
      setSingleRotationDeg(refPlot?.rotationDeg ?? 0);
      setSinglePlotError(null);
    },
    [cemetery]
  );

  const handlePlaceSinglePlot = useCallback(
    (lng: number, lat: number) => {
      if (!cemetery) return;
      if (cemetery.sections.length === 0) {
        setIsSidebarCollapsed(false);
        setLeftTab("SECTIONS");
        setShowCreateSection(true);
        setSectionFormError("Create a section first before placing a plot.");
        setToolMode("SELECT");
        return;
      }
      const preferredId =
        singleSectionId ||
        (sectionFilter !== "ALL" ? sectionFilter : cemetery.sections[0].id);
      applySinglePlotSectionDefaults(preferredId);
      setSinglePlotCoords([lng, lat]);
      setToolMode("SELECT");
    },
    [cemetery, singleSectionId, sectionFilter, applySinglePlotSectionDefaults]
  );

  const handleMovePlot = useCallback(
    async (plotId: string, lng: number, lat: number) => {
      setMovePlotError(null);

      // Instant client-side plot overlap check before optimistic move
      const movingPlot = cemetery?.plots.find((p) => p.id === plotId);
      if (cemetery && movingPlot) {
        const nextPoly = createPlotPolygon(
          lng,
          lat,
          movingPlot.widthFt,
          movingPlot.lengthFt,
          movingPlot.rotationDeg
        );
        const overlappingPlot = findOverlappingPlot(
          nextPoly,
          cemetery.plots.filter((p) => p.id !== plotId),
          { lng, lat }
        );
        if (overlappingPlot) {
          setMovePlotError(
            `Cannot place Plot ${movingPlot.plotNumber} here because it overlaps Plot ${overlappingPlot.plotNumber}.`
          );
          return;
        }
      }

      // Optimistically update position immediately for zero-flicker drag feedback
      setCemetery((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          plots: prev.plots.map((p) =>
            p.id === plotId
              ? {
                  ...p,
                  lng,
                  lat,
                  geometryGeoJson: JSON.stringify(
                    createPlotPolygon(
                      lng,
                      lat,
                      p.widthFt,
                      p.lengthFt,
                      p.rotationDeg
                    )
                  ),
                }
              : p
          ),
        };
      });

      try {
        const res = await fetch(`/api/plots/${plotId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat, lng }),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          setMovePlotError(
            payload.error || "Cannot move plot to that location."
          );
          await fetchCemetery();
          return;
        }
        await fetchCemetery();
      } catch {
        setMovePlotError("Network error while moving plot.");
        await fetchCemetery();
      }
    },
    [cemetery, fetchCemetery]
  );

  const handleCreateSinglePlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cemetery || !singlePlotCoords) return;
    setCreatingSingle(true);
    setSinglePlotError(null);
    try {
      const res = await fetch("/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cemeteryId: cemetery.id,
          sectionId: singleSectionId,
          plotNumber: singlePlotNumber.trim(),
          rowLabel: singleRowLabel.trim() || "A",
          graveNumber: singlePlotNumber.trim().split("-").pop() || "01",
          price: Number(singlePrice),
          widthFt: Number(singleWidthFt) || 4.0,
          lengthFt: Number(singleLengthFt) || 8.5,
          rotationDeg: Number(singleRotationDeg) || 0,
          lat: singlePlotCoords[1],
          lng: singlePlotCoords[0],
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setSinglePlotError(payload.error || "Failed to place plot.");
        return;
      }
      const created = payload as PlotRecord;
      setSinglePlotCoords(null);
      await fetchCemetery();
      setSelectedPlotId(created.id);
      setFlyToTarget({
        lng: created.lng,
        lat: created.lat,
        zoom: 20.8,
        ts: Date.now(),
      });
    } finally {
      setCreatingSingle(false);
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cemetery) return;
    setCreatingSection(true);
    setSectionFormError(null);
    try {
      const res = await fetch("/api/sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cemeteryId: cemetery.id,
          name: newSecName.trim(),
          code: newSecCode.trim().toUpperCase(),
          color: newSecColor,
          description: newSecDescription.trim() || null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setSectionFormError(payload.error || "Failed to create section.");
        return;
      }
      setSingleSectionId(payload.id);
      setNewSecName("");
      setNewSecCode("");
      setNewSecDescription("");
      setShowCreateSection(false);
      await fetchCemetery();
    } finally {
      setCreatingSection(false);
    }
  };

  const handleStartEditSection = (sec: CemeteryOverview["sections"][number]) => {
    setEditingSectionId(sec.id);
    setEditSecName(sec.name);
    setEditSecCode(sec.code);
    setEditSecColor(sec.color || "#10b981");
    setEditSecDescription(sec.description || "");
    setEditSectionError(null);
  };

  const handleSaveEditSection = async (e: React.FormEvent, sectionId: string) => {
    e.preventDefault();
    setSavingSection(true);
    setEditSectionError(null);
    try {
      const res = await fetch(`/api/sections/${sectionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editSecName.trim(),
          code: editSecCode.trim().toUpperCase(),
          color: editSecColor,
          description: editSecDescription.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setEditSectionError(payload.error || "Failed to update section.");
        return;
      }
      setEditingSectionId(null);
      await fetchCemetery();
    } finally {
      setSavingSection(false);
    }
  };

  const handleStartAddSinglePlotToSection = (sectionId: string) => {
    setSingleSectionId(sectionId);
    setSinglePlotError(null);
    setSelectedPlotId(null);
    setToolMode("ADD_SINGLE_PLOT");
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setIsSidebarCollapsed(true);
    }
  };

  const handleStartAppendGridToSection = (
    sec: CemeteryOverview["sections"][number]
  ) => {
    setGridError(null);
    setGridDraft((prev) => ({
      ...prev,
      sectionMode: "EXISTING",
      sectionId: sec.id,
      sectionCode: sec.code,
      hasOrigin: false,
    }));
    setLeftTab("GRID");
    setToolMode("GRID_ORIGIN");
  };

  const handleCommitGrid = async () => {
    if (!cemetery) return;
    if (previewOverlapError) {
      setGridError(previewOverlapError);
      return;
    }
    setCommittingGrid(true);
    setGridError(null);
    try {
      const res = await fetch("/api/plots/batch-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...gridDraft,
          cemeteryId: cemetery.id,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setGridError(payload.error || "Failed to generate grid");
        return;
      }

      await fetchCemetery();
      setGridDraft((p) => ({
        ...p,
        hasOrigin: false,
        sectionName: "",
        sectionCode: "",
      }));
      setLeftTab("EXPLORE");
      setSectionFilter(payload.sectionId);
      setFlyToTarget({
        lng: gridDraft.originLng,
        lat: gridDraft.originLat,
        zoom: 19.8,
        ts: Date.now(),
      });
    } finally {
      setCommittingGrid(false);
    }
  };

  const handleDeleteSection = async (sectionId: string, name: string) => {
    if (
      !window.confirm(
        `Delete section "${name}" and all plots inside it? This cannot be undone.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/sections/${sectionId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (sectionFilter === sectionId) setSectionFilter("ALL");
      setSelectedPlotId(null);
      await fetchCemetery();
    }
  };

  const handleResetDemo = async () => {
    if (
      !window.confirm(
        "Restore sample demo cemetery sections, plots, and placeholder memorials?"
      )
    ) {
      return;
    }
    setLoading(true);
    await fetch("/api/seed", { method: "POST" });
    setSelectedPlotId(null);
    setWalkRoutePlotId(null);
    setSectionFilter("ALL");
    setStatusFilter("ALL");
    await fetchCemetery();
  };

  const handleClearBlankSurvey = async () => {
    if (
      !window.confirm(
        `Clear all sections, plots, deeds, and interments for ${
          cemetery?.name || "this cemetery"
        } so you have a clean satellite canvas to trace rows from scratch?`
      )
    ) {
      return;
    }
    setLoading(true);
    await fetch("/api/seed?action=clear", { method: "POST" });
    setSelectedPlotId(null);
    setWalkRoutePlotId(null);
    setSectionFilter("ALL");
    setStatusFilter("ALL");
    await fetchCemetery();
  };

  const handleDownloadCsvTemplate = () => {
    const blob = new Blob([FULL_CSV_IMPORT_TEMPLATE + "\n"], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cemetery-bulk-import-template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRunCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportingCsv(true);
    setImportFeedback(null);
    try {
      const res = await fetch("/api/import/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportFeedback(data.error || "CSV import failed");
        return;
      }
      const parts = [
        data.updatedPlots > 0 ? `${data.updatedPlots} plot(s) updated` : null,
        `${data.importedInterments} burial(s) created`,
        data.updatedInterments > 0
          ? `${data.updatedInterments} burial(s) updated`
          : null,
        `${data.importedDeeds} deed(s) created`,
        data.updatedDeeds > 0 ? `${data.updatedDeeds} deed(s) updated` : null,
      ].filter(Boolean);

      let msg = `Done: ${parts.join(", ")}.`;
      if (data.unmatchedCount > 0) {
        msg += ` Unmatched (${data.unmatchedCount}): ${data.unmatchedSample.join(", ")}.`;
      }
      if (data.errorCount > 0) {
        msg += ` Warnings (${data.errorCount}): ${data.errorSample.join("; ")}.`;
      }
      setImportFeedback(msg);
      await fetchCemetery();
    } finally {
      setImportingCsv(false);
    }
  };

  if (loading || !cemetery) {
    return (
      <div className="h-dvh w-full bg-slate-950 flex items-center justify-center text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <Compass className="w-8 h-8 text-emerald-400 animate-spin" />
          <p className="text-sm font-medium">
            Loading PlotMapper GIS Workspace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Command Header */}
      <header className="h-14 shrink-0 border-b border-slate-800/90 bg-slate-950/95 px-2.5 sm:px-3.5 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            className={`inline-flex items-center justify-center rounded-lg border p-1.5 text-xs font-medium transition cursor-pointer shrink-0 ${
              isSidebarCollapsed
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30"
                : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
            }`}
            title={
              isSidebarCollapsed
                ? "Open Search & Tools Sidebar"
                : "Collapse Search & Tools Sidebar"
            }
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>

          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-slate-950 font-black shadow-md shrink-0">
            <Compass className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
          </div>

          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold tracking-tight text-white text-xs sm:text-sm truncate">
                {cemetery.name}
              </span>
              <span className="hidden 2xl:inline text-slate-600 shrink-0">/</span>
              <span className="hidden 2xl:inline text-xs font-medium text-emerald-300 shrink-0">
                GIS Admin
              </span>
            </div>
            <p className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">
              {[
                cemetery.address,
                cemetery.city,
                [cemetery.state, cemetery.zip].filter(Boolean).join(" "),
              ]
                .filter(Boolean)
                .join(", ") ||
                `${cemetery.centerLat.toFixed(5)}°, ${cemetery.centerLng.toFixed(5)}°`}
            </p>
          </div>
        </div>

        {/* Live KPI Strip (compact counts on xl laptops, full labels on 2xl wide screens) */}
        <div className="hidden xl:flex items-center gap-3 2xl:gap-4 shrink-0 whitespace-nowrap text-xs bg-slate-900/80 border border-slate-800 rounded-xl px-3 2xl:px-4 py-1.5">
          <div title="Total Mapped Plots">
            <span className="hidden 2xl:inline text-slate-400 mr-1.5">
              Total Plots
            </span>
            <span className="font-bold text-white">{kpis.total}</span>
            <span className="2xl:hidden text-slate-400 ml-1">plots</span>
          </div>
          <div className="h-3.5 w-px bg-slate-800" />
          <div className="flex items-center gap-1.5" title="Available Plots">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="hidden 2xl:inline text-slate-400">Available</span>
            <span className="font-bold text-emerald-400">{kpis.available}</span>
          </div>
          <div
            className="flex items-center gap-1.5"
            title="Reserved / Deeded Plots"
          >
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            <span className="hidden 2xl:inline text-slate-400">Reserved</span>
            <span className="font-bold text-amber-400">{kpis.reserved}</span>
          </div>
          <div className="flex items-center gap-1.5" title="Occupied Plots">
            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
            <span className="hidden 2xl:inline text-slate-400">Occupied</span>
            <span className="font-bold text-blue-400">{kpis.occupied}</span>
          </div>
          <div className="hidden 2xl:block h-3.5 w-px bg-slate-800" />
          <div className="hidden 2xl:block">
            <span className="text-slate-400">Available Value</span>
            <span className="ml-2 font-bold text-white">
              ${kpis.availableValue.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
          <button
            type="button"
            onClick={() => {
              setImportFeedback(null);
              setShowCsvImport(true);
            }}
            className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
            title="Bulk Import Plots, Burials & Deeds CSV"
          >
            <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="hidden lg:inline">Import</span>
          </button>
          <a
            href="/api/export?format=geojson"
            className="hidden md:inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2 py-1.5 text-xs font-medium text-slate-200 transition"
            title="Download GeoJSON Polygons for QGIS / ArcGIS"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="hidden lg:inline">GeoJSON</span>
          </a>
          <a
            href="/api/export?format=csv"
            className="hidden md:inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2 py-1.5 text-xs font-medium text-slate-200 transition"
            title="Download CSV Ledger"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="hidden lg:inline">CSV</span>
          </a>
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-2.5 py-1.5 text-xs shadow transition"
            title="Open Public Visitor Site"
          >
            <span className="hidden sm:inline">Visitor Site</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </Link>
          <Link
            href="/adminpanel/settings"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 hover:border-cyan-400/70 px-2 py-1.5 text-xs font-medium text-cyan-200 transition"
            title="Configure Cemetery Location, Entrances & Reset View Map Area"
          >
            <Settings className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="hidden xl:inline">Config</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowStaffModal(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
            title={`Staff Accounts — Signed in as ${currentUser.email}`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="hidden xl:inline">Staff</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              router.push("/login");
              router.refresh();
            }}
            aria-label="Sign Out"
            className="inline-flex items-center justify-center rounded-lg bg-slate-900 hover:bg-rose-950/70 border border-slate-700/80 hover:border-rose-500/40 p-1.5 text-slate-300 hover:text-rose-200 transition cursor-pointer shrink-0"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Studio */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* Mobile Backdrop When Left Sidebar Is Open */}
        {!isSidebarCollapsed && (
          <div
            onClick={() => setIsSidebarCollapsed(true)}
            className="fixed inset-0 top-14 z-20 bg-slate-950/55 backdrop-blur-[1px] lg:hidden"
          />
        )}

        {/* Left GIS Sidebar (Collapsible Slide-Over on Mobile, Static on Desktop) */}
        {!isSidebarCollapsed && (
          <aside className="absolute inset-y-0 left-0 z-30 w-[calc(100%-40px)] max-w-[360px] lg:static lg:z-auto lg:w-[360px] shrink-0 border-r border-slate-800 bg-slate-950 shadow-2xl lg:shadow-none flex flex-col min-h-0">
            {/* Sidebar Navigation Switcher */}
            <div className="flex items-center gap-1 p-2 border-b border-slate-800 bg-slate-900/40 text-[11.5px]">
              <div className="flex items-center gap-1 flex-1 min-w-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setLeftTab("EXPLORE");
                    if (
                      toolMode === "GRID_ORIGIN" ||
                      toolMode === "BASELINE_ALIGN"
                    ) {
                      setToolMode("SELECT");
                    }
                  }}
                  className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg font-medium whitespace-nowrap transition cursor-pointer ${
                    leftTab === "EXPLORE"
                      ? "bg-slate-800 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>Records</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLeftTab("SECTIONS");
                    if (
                      toolMode === "GRID_ORIGIN" ||
                      toolMode === "BASELINE_ALIGN"
                    ) {
                      setToolMode("SELECT");
                    }
                  }}
                  className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg font-medium whitespace-nowrap transition cursor-pointer ${
                    leftTab === "SECTIONS"
                      ? "bg-indigo-500/20 text-indigo-200 border border-indigo-500/35"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                  <span>Sections</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLeftTab("GRID");
                    if (!gridDraft.hasOrigin) {
                      setToolMode("GRID_ORIGIN");
                    }
                  }}
                  className={`flex-1 min-w-0 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg font-medium whitespace-nowrap transition cursor-pointer ${
                    leftTab === "GRID"
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/30"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Grid3X3 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Plot Editor</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsSidebarCollapsed(true)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
                title="Collapse sidebar"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

          {/* Left Sidebar Content */}
          <div className="flex-1 overflow-y-auto p-3">
            {leftTab === "EXPLORE" && (
              <div className="flex flex-col gap-3">
                {/* Search Box */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search decedent, plot #, family deed, veteran..."
                    className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-9 pr-8 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Section Dropdown + Status Filter Pills */}
                <div className="flex items-center gap-2">
                  <select
                    value={sectionFilter}
                    onChange={(e) => setSectionFilter(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="ALL">
                      All Cemetery Sections ({cemetery.sections.length})
                    </option>
                    {cemetery.sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["ALL", "All"],
                      ["AVAILABLE", "Available"],
                      ["RESERVED", "Reserved"],
                      ["OCCUPIED", "Occupied"],
                      ["VETERAN", "Veterans ★"],
                      ["MAINTENANCE", "Hold"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setStatusFilter(id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition border ${
                        statusFilter === id
                          ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Results Header + Quick Batch Grid CTA */}
                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span>
                    Showing{" "}
                    <strong className="text-slate-200">
                      {filteredPlots.length}
                    </strong>{" "}
                    of {cemetery.plots.length} plots
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLeftTab("GRID");
                      setToolMode("GRID_ORIGIN");
                    }}
                    className="text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>+ Batch Grid</span>
                  </button>
                </div>

                {/* Plot Inventory List */}
                <div className="space-y-1.5">
                  {filteredPlots.slice(0, 120).map((plot) => {
                    const meta =
                      PLOT_STATUS_META[plot.status] ||
                      PLOT_STATUS_META.AVAILABLE;
                    const isSelected = plot.id === selectedPlotId;
                    const hasVeteran = plot.interments.some((i) => i.isVeteran);

                    return (
                      <button
                        key={plot.id}
                        type="button"
                        onClick={() => {
                          setSelectedPlotId(plot.id);
                          setIsSidebarCollapsed(true);
                          setFlyToTarget({
                            lng: plot.lng,
                            lat: plot.lat,
                            zoom: 20.8,
                            ts: Date.now(),
                          });
                        }}
                        className={`w-full text-left rounded-xl p-2.5 border transition cursor-pointer ${
                          isSelected
                            ? "bg-slate-800/95 border-emerald-400/60 shadow-md"
                            : "bg-slate-900/55 hover:bg-slate-900 border-slate-800/80"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.fill }}
                            />
                            <span className="font-mono font-bold text-xs text-white truncate">
                              {plot.plotNumber}
                            </span>
                            {hasVeteran && (
                              <span
                                className="text-indigo-300 text-[11px]"
                                title="Military Veteran"
                              >
                                ★
                              </span>
                            )}
                          </div>
                          <span className="text-[10.5px] text-slate-400 shrink-0">
                            {plot.section?.code} • Row {plot.rowLabel}
                          </span>
                        </div>

                        {plot.interments.length > 0 ? (
                          <div className="mt-1 text-xs text-slate-200 font-medium truncate">
                            {plot.interments
                              .map(
                                (i) =>
                                  `${i.firstName} ${i.lastName}${
                                    i.deathDate
                                      ? ` (${i.deathDate.slice(0, 4)})`
                                      : ""
                                  }`
                              )
                              .join(" • ")}
                          </div>
                        ) : plot.deeds.length > 0 ? (
                          <div className="mt-1 text-[11px] text-amber-300/90 truncate">
                            Deed: {plot.deeds[0].ownerName}
                          </div>
                        ) : (
                          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{plot.plotType}</span>
                            <span className="text-emerald-400 font-semibold">
                              ${plot.price.toLocaleString()}
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                  {filteredPlots.length > 120 && (
                    <p className="text-center text-[11px] text-slate-500 py-2">
                      Showing first 120 matching plots — refine search or click any polygon on the map.
                    </p>
                  )}
                </div>
              </div>
            )}

            {leftTab === "GRID" && (
              <GridGeneratorPanel
                draft={gridDraft}
                onChangeDraft={setGridDraft}
                sections={cemetery.sections}
                previewPlots={previewGrid?.plots || []}
                toolMode={toolMode}
                onSetToolMode={setToolMode}
                onCommitGrid={handleCommitGrid}
                onCancelGrid={() => {
                  setGridError(null);
                  setGridDraft((prev) => ({ ...prev, hasOrigin: false }));
                  setToolMode("SELECT");
                }}
                isSubmitting={committingGrid}
                errorMessage={previewOverlapError || gridError}
                hasOverlapError={Boolean(previewOverlapError)}
              />
            )}

            {leftTab === "SECTIONS" && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Sections ({cemetery.sections.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSectionFormError(null);
                      setShowCreateSection((prev) => !prev);
                    }}
                    className="flex items-center gap-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/35 px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer"
                  >
                    {showCreateSection ? (
                      <>
                        <X className="w-3 h-3" />
                        <span>Cancel</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3 h-3" />
                        <span>New Section</span>
                      </>
                    )}
                  </button>
                </div>

                {showCreateSection && (
                  <form
                    onSubmit={handleCreateSection}
                    className="rounded-xl bg-slate-900 border border-emerald-500/40 p-3 space-y-2.5"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      Create New Section
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Section Name *
                        </label>
                        <input
                          required
                          type="text"
                          value={newSecName}
                          onChange={(e) => setNewSecName(e.target.value)}
                          placeholder="e.g. North Addition"
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Code *
                        </label>
                        <input
                          required
                          type="text"
                          maxLength={8}
                          value={newSecCode}
                          onChange={(e) =>
                            setNewSecCode(e.target.value.toUpperCase())
                          }
                          placeholder="NA"
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-mono uppercase text-white focus:border-emerald-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Description (optional)
                      </label>
                      <input
                        type="text"
                        value={newSecDescription}
                        onChange={(e) => setNewSecDescription(e.target.value)}
                        placeholder="Notes about this section..."
                        className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] text-slate-400">
                        Boundary Color
                      </span>
                      <div className="flex items-center gap-1.5">
                        {SECTION_COLOR_PRESETS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setNewSecColor(c)}
                            className={`w-5 h-5 rounded-full border-2 transition cursor-pointer ${
                              newSecColor === c
                                ? "border-white scale-110"
                                : "border-transparent opacity-75 hover:opacity-100"
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>

                    {sectionFormError && (
                      <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                        {sectionFormError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={creatingSection}
                      className="w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 text-xs transition cursor-pointer disabled:opacity-60"
                    >
                      {creatingSection ? "Creating..." : "Create Section"}
                    </button>
                  </form>
                )}

                {cemetery.sections.length === 0 && !showCreateSection && (
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 text-center space-y-2">
                    <p className="text-slate-300 font-medium">
                      No sections yet
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Create a section above, then add single plots or generate
                      rows of plots inside it.
                    </p>
                  </div>
                )}

                {cemetery.sections.map((sec) => {
                  const secPlots = cemetery.plots.filter(
                    (p) => p.sectionId === sec.id
                  );
                  const occ = secPlots.filter(
                    (p) => p.status === "OCCUPIED"
                  ).length;
                  const resv = secPlots.filter(
                    (p) => p.status === "RESERVED"
                  ).length;
                  const avail = secPlots.filter(
                    (p) => p.status === "AVAILABLE"
                  ).length;
                  const pct =
                    secPlots.length > 0
                      ? Math.round(((occ + resv) / secPlots.length) * 100)
                      : 0;
                  const isEditing = editingSectionId === sec.id;

                  return (
                    <div
                      key={sec.id}
                      className={`rounded-xl bg-slate-900/75 border p-3 space-y-2.5 ${
                        isEditing ? "border-indigo-400/60" : "border-slate-800"
                      }`}
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => handleSaveEditSection(e, sec.id)}
                          className="space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                              Modify Section
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingSectionId(null)}
                              className="text-slate-400 hover:text-white text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div className="col-span-2">
                              <label className="block text-[11px] text-slate-400 mb-1">
                                Section Name *
                              </label>
                              <input
                                required
                                type="text"
                                value={editSecName}
                                onChange={(e) => setEditSecName(e.target.value)}
                                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-400 mb-1">
                                Code *
                              </label>
                              <input
                                required
                                type="text"
                                maxLength={8}
                                value={editSecCode}
                                onChange={(e) =>
                                  setEditSecCode(e.target.value.toUpperCase())
                                }
                                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-mono uppercase text-white focus:border-indigo-400 focus:outline-none"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Description
                            </label>
                            <textarea
                              rows={2}
                              value={editSecDescription}
                              onChange={(e) =>
                                setEditSecDescription(e.target.value)
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
                            />
                          </div>

                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-slate-400">
                              Boundary Color
                            </span>
                            <div className="flex items-center gap-1.5">
                              {SECTION_COLOR_PRESETS.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => setEditSecColor(c)}
                                  className={`w-5 h-5 rounded-full border-2 transition cursor-pointer ${
                                    editSecColor === c
                                      ? "border-white scale-110"
                                      : "border-transparent opacity-75 hover:opacity-100"
                                  }`}
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                            </div>
                          </div>

                          {editSectionError && (
                            <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                              {editSectionError}
                            </div>
                          )}

                          <div className="flex items-center gap-2 pt-0.5">
                            <button
                              type="submit"
                              disabled={savingSection}
                              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-semibold py-1.5 text-xs transition cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {savingSection ? "Saving..." : "Save Section"}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSectionId(null)}
                              className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ backgroundColor: sec.color }}
                                />
                                <span className="font-bold text-white text-sm truncate">
                                  {sec.name}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-slate-400">
                                Code: {sec.code} • {secPlots.length} plots
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditSection(sec)}
                                className="rounded-lg bg-slate-800 hover:bg-indigo-500/25 border border-slate-700 hover:border-indigo-400/50 px-2 py-1 text-[11px] text-slate-200 hover:text-indigo-200 flex items-center gap-1 transition cursor-pointer"
                                title="Modify section name, code, color, or description"
                              >
                                <Pencil className="w-3 h-3 text-indigo-300" />
                                <span>Edit</span>
                              </button>
                              {secPlots.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const first = secPlots[0];
                                    if (first) {
                                      setFlyToTarget({
                                        lng: first.lng,
                                        lat: first.lat,
                                        zoom: 19.9,
                                        ts: Date.now(),
                                      });
                                    }
                                  }}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 transition cursor-pointer"
                                  title="Zoom to section"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteSection(sec.id, sec.name)
                                }
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                                title="Delete section"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {sec.description && (
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              {sec.description}
                            </p>
                          )}

                          {/* Quick Section Actions: Add Single Plot or Add Grid Rows */}
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleStartAddSinglePlotToSection(sec.id)
                              }
                              className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 px-2 py-1.5 text-[11px] font-semibold text-emerald-300 transition cursor-pointer"
                            >
                              <PlusSquare className="w-3.5 h-3.5" />
                              <span>Add Plot</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartAppendGridToSection(sec)}
                              className="flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 px-2 py-1.5 text-[11px] font-semibold text-cyan-300 transition cursor-pointer"
                            >
                              <Grid3X3 className="w-3.5 h-3.5" />
                              <span>Add Rows</span>
                            </button>
                          </div>

                          <div>
                            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                              <span>Sold / Occupied Utilization</span>
                              <span className="font-semibold text-white">
                                {pct}%
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: sec.color,
                                }}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1 text-center text-[11px] pt-1">
                            <div className="rounded-lg bg-slate-950/80 py-1">
                              <div className="text-emerald-400 font-bold">
                                {avail}
                              </div>
                              <div className="text-slate-500 text-[10px]">
                                Avail
                              </div>
                            </div>
                            <div className="rounded-lg bg-slate-950/80 py-1">
                              <div className="text-amber-400 font-bold">
                                {resv}
                              </div>
                              <div className="text-slate-500 text-[10px]">
                                Reserved
                              </div>
                            </div>
                            <div className="rounded-lg bg-slate-950/80 py-1">
                              <div className="text-blue-400 font-bold">
                                {occ}
                              </div>
                              <div className="text-slate-500 text-[10px]">
                                Occupied
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}

                <div className="pt-3 border-t border-slate-800 space-y-2">
                  {/* Mobile Data Import / Export Shortcuts */}
                  <div className="grid grid-cols-3 gap-1.5 sm:hidden pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSidebarCollapsed(true);
                        setImportFeedback(null);
                        setShowCsvImport(true);
                      }}
                      className="flex items-center justify-center gap-1 rounded-lg bg-slate-900 border border-slate-800 py-2 text-[11px] text-amber-300 font-medium"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Import</span>
                    </button>
                    <a
                      href="/api/export?format=geojson"
                      className="flex items-center justify-center gap-1 rounded-lg bg-slate-900 border border-slate-800 py-2 text-[11px] text-cyan-300 font-medium"
                    >
                      <Download className="w-3 h-3" />
                      <span>GeoJSON</span>
                    </a>
                    <a
                      href="/api/export?format=csv"
                      className="flex items-center justify-center gap-1 rounded-lg bg-slate-900 border border-slate-800 py-2 text-[11px] text-emerald-300 font-medium"
                    >
                      <Download className="w-3 h-3" />
                      <span>CSV</span>
                    </a>
                  </div>

                  <Link
                    href="/adminpanel/settings"
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 py-2 text-xs font-semibold text-cyan-200 transition"
                  >
                    <Settings className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Configure Cemetery Location & Reset View</span>
                  </Link>

                  <button
                    type="button"
                    onClick={handleClearBlankSurvey}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-rose-950/50 border border-slate-800 hover:border-rose-500/40 py-2 text-xs text-slate-300 hover:text-rose-200 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Sections & Plots (Blank Canvas)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 py-2 text-xs text-slate-400 hover:text-white transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Restore Sample Demo Data</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          </aside>
        )}

        {/* Center Interactive MapLibre Canvas */}
        <main className="flex-1 relative min-w-0 h-full">
          <CemeteryMap
            centerLat={cemetery.centerLat}
            centerLng={cemetery.centerLng}
            defaultZoom={cemetery.defaultZoom}
            entranceLat={cemetery.entranceLat}
            entranceLng={cemetery.entranceLng}
            entranceLabel={cemetery.entranceLabel}
            resetBounds={configuredResetBounds}
            entrances={activeEntrances}
            sections={cemetery.sections}
            plots={cemetery.plots}
            matchedPlotIds={matchedPlotIds}
            selectedPlotId={selectedPlotId}
            onSelectPlot={(id) => {
              setSelectedPlotId(id);
              if (id) {
                setIsSidebarCollapsed(true);
                const clickedPlot = cemetery.plots.find((p) => p.id === id);
                if (clickedPlot) {
                  setFlyToTarget({
                    lng: clickedPlot.lng,
                    lat: clickedPlot.lat,
                    ts: Date.now(),
                  });
                }
              } else if (toolMode === "MOVE_PLOT") {
                setToolMode("SELECT");
              }
            }}
            toolMode={toolMode}
            onChangeToolMode={(mode) => {
              if (mode === "ADD_SINGLE_PLOT" && cemetery.sections.length === 0) {
                setIsSidebarCollapsed(false);
                setLeftTab("SECTIONS");
                setShowCreateSection(true);
                setSectionFormError(
                  "Create a section first before placing a single plot."
                );
                setToolMode("SELECT");
                return;
              }
              setToolMode(mode);
              if (mode === "GRID_ORIGIN" || mode === "BASELINE_ALIGN") {
                setIsSidebarCollapsed(false);
                setLeftTab("GRID");
              }
            }}
            onOpenSections={() => {
              if (!isSidebarCollapsed && leftTab === "SECTIONS") {
                setIsSidebarCollapsed(true);
              } else {
                setIsSidebarCollapsed(false);
                setLeftTab("SECTIONS");
                if (
                  toolMode === "GRID_ORIGIN" ||
                  toolMode === "BASELINE_ALIGN"
                ) {
                  setToolMode("SELECT");
                }
              }
            }}
            isSectionsPanelOpen={!isSidebarCollapsed && leftTab === "SECTIONS"}
            onOpenSearchTools={
              isSidebarCollapsed
                ? () => setIsSidebarCollapsed(false)
                : undefined
            }
            activeSinglePlotSectionLabel={(() => {
              const sec =
                cemetery.sections.find((s) => s.id === singleSectionId) ||
                cemetery.sections[0];
              return sec ? `${sec.code} — ${sec.name}` : null;
            })()}
            previewGrid={previewGrid}
            onPickGridOrigin={handlePickGridOrigin}
            onDragGridOrigin={handleDragGridOrigin}
            onCompleteBaseline={handleCompleteBaseline}
            onPlaceSinglePlot={handlePlaceSinglePlot}
            onMovePlot={handleMovePlot}
            walkingRoute={walkingRoute}
            flyToTarget={flyToTarget}
            rightOverlayPadding={walkingRoute ? 350 : 0}
          />

          {/* Move Plot Overlap / Validation Error Banner */}
          {movePlotError && (
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-20 max-w-md w-[calc(100%-24px)] rounded-xl bg-rose-950/95 border border-rose-400/60 px-3.5 py-2.5 text-xs text-rose-100 shadow-2xl backdrop-blur-md flex items-start justify-between gap-3">
              <span>{movePlotError}</span>
              <button
                type="button"
                onClick={() => setMovePlotError(null)}
                className="shrink-0 text-rose-300 hover:text-white"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Walk-to-Plot Directions Card Overlay */}
          {walkingRoute && (
            <div className="absolute top-16 left-3 right-3 sm:left-auto sm:right-4 z-10 sm:w-80 rounded-2xl bg-slate-900/95 border border-sky-400/40 p-3.5 text-xs shadow-2xl backdrop-blur-md space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sky-300">
                  Walk-to-Plot Navigation ({walkingRoute.targetPlot.plotNumber})
                </span>
                <button
                  type="button"
                  onClick={() => setWalkRoutePlotId(null)}
                  className="text-slate-400 hover:text-white text-[11px]"
                >
                  Close
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                <span className="font-semibold text-white">
                  {walkingRoute.totalDistanceFt} ft from{" "}
                  {walkingRoute.entrance.shortLabel}
                </span>
                <span>•</span>
                <span>~{walkingRoute.estimatedMinutes} min walk</span>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300 pt-1 border-t border-slate-800">
                {walkingRoute.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          {/* CSV Bulk Import Modal */}
          {showCsvImport && (
            <div className="absolute inset-0 z-20 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
              <form
                onSubmit={handleRunCsvImport}
                className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 p-4 shadow-2xl space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Bulk Import Plots, Burials & Deeds (CSV)
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Matches <code className="text-cyan-300">PlotNumber</code>{" "}
                      or <code className="text-cyan-300">Block, Row, Lot, Grave</code>.
                      Include only the columns you need — all overview, burial,
                      and deed fields are supported.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCsvImport(false)}
                    className="text-slate-400 hover:text-white px-2 py-1 shrink-0"
                  >
                    Close
                  </button>
                </div>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-1.5 text-[10.5px] text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200">
                      Supported Column Groups
                    </span>
                    <button
                      type="button"
                      onClick={handleDownloadCsvTemplate}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 px-2 py-1 text-[10.5px] font-semibold text-cyan-300 transition cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download Full Template (.csv)</span>
                    </button>
                  </div>
                  <div className="leading-relaxed text-slate-400">
                    <strong className="text-emerald-300">Overview:</strong>{" "}
                    Status, PlotType, Price, Capacity, MonumentType, Notes,
                    WidthFt, LengthFt, RotationDeg
                    <br />
                    <strong className="text-blue-300">Burial:</strong>{" "}
                    FirstName, MiddleName, LastName, MaidenName, Suffix,
                    BirthDate, DeathDate, BurialDate, IntermentType, Veteran,
                    VeteranBranch, FuneralHome, Epitaph, Obituary, IsPublic
                    <br />
                    <strong className="text-amber-300">Deed:</strong>{" "}
                    DeedNumber, DeedOwner, OwnerPhone, OwnerEmail, OwnerAddress,
                    PurchaseDate, PurchasePrice, DeedStatus, DeedNotes
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Upload .csv file or paste spreadsheet rows below
                  </label>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string") {
                          setCsvText(reader.result);
                        }
                      };
                      reader.readAsText(file);
                    }}
                    className="w-full text-[11px] text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-300 hover:file:bg-slate-700 mb-2"
                  />
                  <textarea
                    rows={6}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 p-2.5 font-mono text-[11px] text-slate-200 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                {importFeedback && (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-2.5 text-[11px] text-emerald-200">
                    {importFeedback}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCsvImport(false)}
                    className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-slate-300"
                  >
                    Done
                  </button>
                  <button
                    type="submit"
                    disabled={importingCsv}
                    className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-4 py-2 transition"
                  >
                    {importingCsv ? "Importing..." : "Import Records"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Single Plot Quick-Create Modal */}
          {showStaffModal && (
            <StaffAuthModal
              currentUser={currentUser}
              onClose={() => setShowStaffModal(false)}
            />
          )}
          {singlePlotCoords && (
            <div className="absolute inset-0 z-20 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
              <form
                onSubmit={handleCreateSinglePlot}
                className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-4 shadow-2xl space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    Add Single Plot to Section
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSinglePlotError(null);
                      setSinglePlotCoords(null);
                    }}
                    className="text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 font-mono">
                  GPS: {singlePlotCoords[1].toFixed(6)}°,{" "}
                  {singlePlotCoords[0].toFixed(6)}°
                </p>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Section
                  </label>
                  <select
                    value={singleSectionId}
                    onChange={(e) =>
                      applySinglePlotSectionDefaults(e.target.value)
                    }
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                  >
                    {cemetery.sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Plot Number *
                    </label>
                    <input
                      required
                      type="text"
                      value={singlePlotNumber}
                      onChange={(e) => setSinglePlotNumber(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Row Label
                    </label>
                    <input
                      required
                      type="text"
                      value={singleRowLabel}
                      onChange={(e) => setSingleRowLabel(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Width (ft)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={1}
                      value={singleWidthFt}
                      onChange={(e) => setSingleWidthFt(Number(e.target.value))}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Length (ft)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={1}
                      value={singleLengthFt}
                      onChange={(e) => setSingleLengthFt(Number(e.target.value))}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Angle (°)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      max={360}
                      value={singleRotationDeg}
                      onChange={(e) =>
                        setSingleRotationDeg(Number(e.target.value))
                      }
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Listed Price ($)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={singlePrice}
                    onChange={(e) => setSinglePrice(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                  />
                </div>

                {singlePlotError && (
                  <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                    {singlePlotError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={creatingSingle}
                  className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 transition cursor-pointer disabled:opacity-60"
                >
                  {creatingSingle ? "Saving..." : "Place Plot Polygon"}
                </button>
              </form>
            </div>
          )}
        </main>

        {/* Right Contextual Plot Inspector Drawer */}
        {selectedPlot && (
          <PlotInspector
            key={selectedPlot.id}
            plot={selectedPlot}
            onClose={() => {
              setSelectedPlotId(null);
              if (toolMode === "MOVE_PLOT") {
                setToolMode("SELECT");
              }
            }}
            onRefresh={fetchCemetery}
            onFlyToPlot={(p) =>
              setFlyToTarget({
                lng: p.lng,
                lat: p.lat,
                zoom: 21.1,
                ts: Date.now(),
              })
            }
            onToggleWalkRoute={(p) =>
              setWalkRoutePlotId((cur) => (cur === p.id ? null : p.id))
            }
            isWalkRouteActive={walkRoutePlotId === selectedPlot.id}
          />
        )}
      </div>
    </div>
  );
}
