"use client";

import React from "react";
import {
  CheckCircle2,
  Crosshair,
  Grid3X3,
  RotateCw,
  Sparkles,
  Waypoints,
} from "lucide-react";
import { GeneratedPlotCandidate, GridGeneratorParams } from "@/lib/geo";
import { SectionRecord } from "@/lib/types";
import { MapToolMode } from "./CemeteryMap";

export interface GridDraftState extends GridGeneratorParams {
  sectionMode: "NEW" | "EXISTING";
  sectionId: string;
  sectionName: string;
  sectionColor: string;
  sectionDescription: string;
  hasOrigin: boolean;
}

interface GridGeneratorPanelProps {
  draft: GridDraftState;
  onChangeDraft: (updater: (prev: GridDraftState) => GridDraftState) => void;
  sections: SectionRecord[];
  previewPlots: GeneratedPlotCandidate[];
  toolMode: MapToolMode;
  onSetToolMode: (mode: MapToolMode) => void;
  onCommitGrid: () => Promise<void>;
  onCancelGrid: () => void;
  isSubmitting: boolean;
  errorMessage: string | null;
  hasOverlapError?: boolean;
}

const SECTION_COLORS = [
  "#10b981",
  "#3b82f6",
  "#6366f1",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
];

export default function GridGeneratorPanel({
  draft,
  onChangeDraft,
  sections,
  previewPlots,
  toolMode,
  onSetToolMode,
  onCommitGrid,
  onCancelGrid,
  isSubmitting,
  errorMessage,
  hasOverlapError = false,
}: GridGeneratorPanelProps) {
  const applyPreset = (
    preset:
      | "FAMILY_4LOT"
      | "PIONEER_8LOT"
      | "STANDARD"
      | "CREMATION"
      | "MAUSOLEUM"
  ) => {
    onChangeDraft((prev) => {
      switch (preset) {
        case "FAMILY_4LOT":
          return {
            ...prev,
            bearingDeg: 0,
            plotType: "STANDARD",
            widthFt: 4.0,
            lengthFt: 8.5,
            colGapFt: 0.5,
            rowGapFt: 3.5,
            plotsPerLot: 4,
            lotStartNumber: 1,
            capacity: 2,
            defaultPrice: 1200,
          };
        case "PIONEER_8LOT":
          return {
            ...prev,
            bearingDeg: 0,
            plotType: "STANDARD",
            widthFt: 4.0,
            lengthFt: 8.5,
            colGapFt: 0.5,
            rowGapFt: 4.0,
            plotsPerLot: 8,
            lotStartNumber: 50,
            capacity: 3,
            defaultPrice: 900,
          };
        case "STANDARD":
          return {
            ...prev,
            plotType: "STANDARD",
            widthFt: 4.0,
            lengthFt: 8.5,
            colGapFt: 0.5,
            rowGapFt: 3.5,
            plotsPerLot: 1,
            capacity: 3,
            defaultPrice: 900,
          };
        case "CREMATION":
          return {
            ...prev,
            plotType: "CREMATION",
            widthFt: 3.0,
            lengthFt: 3.0,
            colGapFt: 1.0,
            rowGapFt: 3.0,
            plotsPerLot: 1,
            capacity: 3,
            defaultPrice: 900,
          };
        case "MAUSOLEUM":
          return {
            ...prev,
            plotType: "MAUSOLEUM",
            widthFt: 3.8,
            lengthFt: 7.8,
            colGapFt: 0.3,
            rowGapFt: 4.0,
            plotsPerLot: 1,
            capacity: 2,
            defaultPrice: 1800,
          };
      }
    });
  };

  const totalCount = previewPlots.length;
  const firstCode = previewPlots[0]?.plotNumber || "—";
  const lastCode = previewPlots[previewPlots.length - 1]?.plotNumber || "—";
  const totalValue = totalCount * (draft.defaultPrice || 0);

  return (
    <div className="flex flex-col gap-4 text-xs text-slate-200">
      {/* Header Banner */}
      <div className="rounded-xl bg-gradient-to-br from-cyan-950/80 via-slate-900 to-slate-900 border border-cyan-500/30 p-3.5">
        <div className="flex items-center gap-2 text-cyan-300 font-semibold text-sm">
          <Grid3X3 className="w-4 h-4" />
          <span>Plot Editor</span>
        </div>
        <p className="text-slate-400 text-[11.5px] mt-1 leading-relaxed">
          Generate angled rows of numbered graves with real-world dimensions. Preview polygons live on satellite imagery before saving.
        </p>

        {/* Step 1: Anchor & Align */}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button
            type="button"
            onClick={() =>
              onSetToolMode(
                toolMode === "GRID_ORIGIN" ? "SELECT" : "GRID_ORIGIN"
              )
            }
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold transition border ${
              toolMode === "GRID_ORIGIN"
                ? "bg-cyan-400 text-slate-950 border-cyan-300 shadow"
                : "bg-slate-800/90 text-cyan-200 border-cyan-500/30 hover:bg-slate-800"
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>
              {draft.hasOrigin ? "Move Plot Section" : "1. Pick Origin"}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onSetToolMode(
                toolMode === "BASELINE_ALIGN" ? "SELECT" : "BASELINE_ALIGN"
              )
            }
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold transition border ${
              toolMode === "BASELINE_ALIGN"
                ? "bg-cyan-400 text-slate-950 border-cyan-300 shadow"
                : "bg-slate-800/90 text-cyan-200 border-cyan-500/30 hover:bg-slate-800"
            }`}
          >
            <Waypoints className="w-3.5 h-3.5" />
            <span>Draw Row Line</span>
          </button>
        </div>

        <div className="mt-2 text-[11px] font-mono text-slate-400 flex items-center justify-between">
          <span>
            Origin:{" "}
            {draft.hasOrigin
              ? `${draft.originLat.toFixed(5)}°, ${draft.originLng.toFixed(5)}°`
              : "Click map to place"}
          </span>
          {draft.hasOrigin && (
            <span
              className={
                hasOverlapError
                  ? "text-rose-300 font-semibold"
                  : "text-cyan-300 font-semibold"
              }
            >
              {hasOverlapError ? "Overlap Detected" : "Live Preview Active"}
            </span>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/50 px-3 py-2.5 text-[11.5px] text-rose-200 font-medium leading-relaxed">
          {errorMessage}
        </div>
      )}

      {/* Quick Presets */}
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          Layout Template
        </label>
        <div className="flex flex-wrap gap-1.5">
          {[
            ["FAMILY_4LOT", "4-Grave Family Lot"],
            ["PIONEER_8LOT", "8-Grave Family Lot"],
            ["STANDARD", "Single Row-Grave"],
            ["CREMATION", "Cremain Section"],
            ["MAUSOLEUM", "Mausoleum Bay"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() =>
                applyPreset(
                  key as
                    | "FAMILY_4LOT"
                    | "PIONEER_8LOT"
                    | "STANDARD"
                    | "CREMATION"
                    | "MAUSOLEUM"
                )
              }
              className="rounded-lg bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700 px-2.5 py-1 text-[11px] text-slate-200 transition"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Target Section */}
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Target Section
          </span>
          <div className="flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() =>
                onChangeDraft((p) => ({ ...p, sectionMode: "NEW" }))
              }
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                draft.sectionMode === "NEW"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400"
              }`}
            >
              New Section
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeDraft((p) => {
                  const chosen =
                    sections.find((s) => s.id === p.sectionId) || sections[0];
                  return {
                    ...p,
                    sectionMode: "EXISTING",
                    sectionId: chosen?.id || "",
                    sectionCode: chosen?.code || p.sectionCode,
                    hasOrigin: false,
                    rowStartNumber: 6,
                  };
                });
                onSetToolMode("GRID_ORIGIN");
              }}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                draft.sectionMode === "EXISTING"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400"
              }`}
            >
              Append Existing
            </button>
          </div>
        </div>

        {draft.sectionMode === "NEW" ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Section Name
                </label>
                <input
                  type="text"
                  value={draft.sectionName}
                  onChange={(e) =>
                    onChangeDraft((p) => ({ ...p, sectionName: e.target.value }))
                  }
                  placeholder="e.g. North Lawn"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Code Prefix
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={draft.sectionCode}
                  onChange={(e) =>
                    onChangeDraft((p) => ({
                      ...p,
                      sectionCode: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="MAPLE"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs font-mono uppercase text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[11px] text-slate-400">Boundary Color</span>
              <div className="flex items-center gap-1.5">
                {SECTION_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() =>
                      onChangeDraft((p) => ({ ...p, sectionColor: c }))
                    }
                    className={`w-5 h-5 rounded-full border-2 transition ${
                      draft.sectionColor === c
                        ? "border-white scale-110"
                        : "border-transparent opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Select Existing Section
            </label>
            <select
              value={draft.sectionId}
              onChange={(e) => {
                const sec = sections.find((s) => s.id === e.target.value);
                onChangeDraft((p) => ({
                  ...p,
                  sectionId: e.target.value,
                  sectionCode: sec?.code || p.sectionCode,
                }));
              }}
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Grid Geometry & Angle */}
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Rows, Columns & Bearing Angle
          </span>
          <span className="font-mono text-cyan-300 font-semibold">
            {draft.bearingDeg.toFixed(1)}°
          </span>
        </div>

        <div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={359.5}
              step={0.5}
              value={draft.bearingDeg}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  bearingDeg: Number(e.target.value),
                }))
              }
              className="w-full accent-cyan-400"
            />
            <button
              type="button"
              onClick={() =>
                onChangeDraft((p) => ({
                  ...p,
                  bearingDeg: Number(((p.bearingDeg + 90) % 360).toFixed(1)),
                }))
              }
              className="shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[11px] flex items-center gap-1"
              title="Rotate +90°"
            >
              <RotateCw className="w-3 h-3" />
              <span>+90°</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Number of Rows
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={draft.rows}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  rows: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Plots per Row
            </label>
            <input
              type="number"
              min={1}
              max={80}
              value={draft.cols}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  cols: Math.max(1, Math.min(80, Number(e.target.value) || 1)),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Plot Width (ft)
            </label>
            <input
              type="number"
              step={0.5}
              min={1.5}
              max={20}
              value={draft.widthFt}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  widthFt: Math.max(1, Number(e.target.value) || 4),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Plot Length (ft)
            </label>
            <input
              type="number"
              step={0.5}
              min={1.5}
              max={25}
              value={draft.lengthFt}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  lengthFt: Math.max(1, Number(e.target.value) || 8.5),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Row Walkway (ft)
            </label>
            <input
              type="number"
              step={0.5}
              min={0}
              max={30}
              value={draft.rowGapFt}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  rowGapFt: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Side Gap (ft)
            </label>
            <input
              type="number"
              step={0.25}
              min={0}
              max={10}
              value={draft.colGapFt}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  colGapFt: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
        </div>
      </div>

      {/* Numbering & Pricing */}
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 space-y-2.5">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Numbering, Lots & Pricing
        </span>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Row Labels
            </label>
            <select
              value={draft.rowLabelStyle}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  rowLabelStyle: e.target.value as "ALPHA" | "NUMERIC",
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2 py-1.5 text-xs text-white"
            >
              <option value="ALPHA">Letters (A, B, C...)</option>
              <option value="NUMERIC">Numbers (1, 2, 3...)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Sequence Flow
            </label>
            <select
              value={draft.numberingDirection}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  numberingDirection: e.target.value as
                    | "LEFT_TO_RIGHT"
                    | "SERPENTINE",
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2 py-1.5 text-xs text-white"
            >
              <option value="LEFT_TO_RIGHT">Standard (1 → N)</option>
              <option value="SERPENTINE">Serpentine (Snake)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Starting Row #
            </label>
            <input
              type="number"
              min={1}
              value={draft.rowStartNumber}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  rowStartNumber: Math.max(1, Number(e.target.value) || 1),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Plots per Family Lot
            </label>
            <select
              value={draft.plotsPerLot}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  plotsPerLot: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2 py-1.5 text-xs text-white"
            >
              <option value={1}>None (Row-Grave only)</option>
              <option value={2}>2 Graves per Lot</option>
              <option value={4}>4 Graves per Lot</option>
              <option value={6}>6 Graves per Lot</option>
              <option value={8}>8 Graves per Family Lot</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Price per Plot ($)
            </label>
            <input
              type="number"
              step={50}
              min={0}
              value={draft.defaultPrice}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  defaultPrice: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Burial Capacity
            </label>
            <input
              type="number"
              min={1}
              max={8}
              value={draft.capacity}
              onChange={(e) =>
                onChangeDraft((p) => ({
                  ...p,
                  capacity: Math.max(1, Number(e.target.value) || 1),
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
        </div>
      </div>

      {/* Summary & Commit Button */}
      <div className="rounded-xl bg-slate-900 border border-slate-700/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400">Plots to Generate</span>
          <span className="font-bold text-white text-sm">{totalCount} plots</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400">ID Range</span>
          <span className="font-mono text-cyan-300">
            {firstCode} → {lastCode}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400">Projected Inventory Value</span>
          <span className="font-semibold text-emerald-400">
            ${totalValue.toLocaleString()}
          </span>
        </div>

        {errorMessage && (
          <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-2 text-[11px] text-rose-200">
            {errorMessage}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!draft.hasOrigin || isSubmitting || hasOverlapError}
            onClick={onCommitGrid}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold py-2.5 px-2.5 text-xs shadow-lg transition cursor-pointer disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <span>Generating GIS Polygons...</span>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Commit {totalCount} Plots to Cemetery Map</span>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancelGrid}
            className="shrink-0 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-slate-200 hover:text-rose-200 font-semibold py-2.5 px-3 text-xs transition cursor-pointer disabled:opacity-50"
            title="Clear preview plots from map"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
