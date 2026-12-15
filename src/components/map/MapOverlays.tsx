"use client";

import React from "react";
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
import type { LngLatTuple } from "@/lib/geo";
import { PLOT_STATUS_META, PlotRecord } from "@/lib/types";
import type { MapToolMode } from "../CemeteryMap";

interface MapOverlaysProps {
  readOnlyVisitorMode: boolean;
  toolMode: MapToolMode;
  onChangeToolMode: (mode: MapToolMode) => void;
  selectedPlot: PlotRecord | null;
  hasOnMovePlot: boolean;
  onOpenSections?: () => void;
  isSectionsPanelOpen: boolean;
  showPlotOverlay: boolean;
  onTogglePlotOverlay: () => void;
  onRecenter: () => void;
  onOpenSearchTools?: () => void;
  moveDragDeltaFt: number | null;
  hasPreviewOrigin: boolean;
  previewCount: number;
  hasAnchorPointA: boolean;
  activeSinglePlotSectionLabel?: string | null;
  measureSummary: {
    distanceFt: number;
    distanceMeters: number;
    bearingDeg: number;
  } | null;
  onClearMeasure: () => void;
  zoomLevel: number;
  cursorCoords: LngLatTuple | null;
}

export default function MapOverlays({
  readOnlyVisitorMode,
  toolMode,
  onChangeToolMode,
  selectedPlot,
  hasOnMovePlot,
  onOpenSections,
  isSectionsPanelOpen,
  showPlotOverlay,
  onTogglePlotOverlay,
  onRecenter,
  onOpenSearchTools,
  moveDragDeltaFt,
  hasPreviewOrigin,
  previewCount,
  hasAnchorPointA,
  activeSinglePlotSectionLabel,
  measureSummary,
  onClearMeasure,
  zoomLevel,
  cursorCoords,
}: MapOverlaysProps) {
  return (
    <>
      {/* Top-Left GIS Mode Toolbar & Contextual Stack */}
      <div className="absolute top-3 left-3 right-3 sm:right-auto z-10 flex flex-col items-start gap-2 pointer-events-none">
        <div className="flex items-start gap-1.5 sm:gap-2 max-w-full overflow-x-auto no-scrollbar pointer-events-auto">
          {!readOnlyVisitorMode && (
            <div className="flex items-start gap-1.5 shrink-0 rounded-xl bg-slate-900/92 border border-slate-700/70 p-1.5 shadow-xl backdrop-blur-md">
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

                {selectedPlot && hasOnMovePlot && (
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
            onClick={onTogglePlotOverlay}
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
            onClick={onRecenter}
            className="shrink-0 flex items-center gap-1.5 rounded-xl bg-slate-900/92 border border-slate-700/70 px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white shadow-xl backdrop-blur-md transition cursor-pointer"
            title="Reset Cemetery Overview"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Reset View</span>
          </button>
        </div>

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
                  {hasPreviewOrigin ? (
                    <>
                      <strong>Move Plot Section:</strong> Click and drag the
                      preview section with your mouse to reposition it.
                    </>
                  ) : (
                    <>
                      <strong>Plot Editor Origin:</strong> Click anywhere on the
                      map to anchor the bottom-left corner of your new plot
                      rows.
                    </>
                  )}
                </span>
              )}
              {toolMode === "BASELINE_ALIGN" && (
                <span>
                  <strong>Draw Row Line:</strong>{" "}
                  {hasAnchorPointA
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
                  {hasAnchorPointA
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
              onClick={onClearMeasure}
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
        {previewCount > 0 && (
          <div className="flex items-center gap-1.5 text-cyan-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm inline-block bg-cyan-400/70 border border-cyan-200" />
            <span>Ghost Preview ({previewCount})</span>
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
    </>
  );
}
