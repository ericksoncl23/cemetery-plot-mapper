"use client";

import React from "react";
import type { SectionRecord } from "@/lib/types";

interface SinglePlotModalProps {
  coords: [number, number];
  sections: SectionRecord[];
  sectionId: string;
  onChangeSection: (sectionId: string) => void;
  plotNumber: string;
  onChangePlotNumber: (val: string) => void;
  rowLabel: string;
  onChangeRowLabel: (val: string) => void;
  widthFt: number;
  onChangeWidthFt: (val: number) => void;
  lengthFt: number;
  onChangeLengthFt: (val: number) => void;
  rotationDeg: number;
  onChangeRotationDeg: (val: number) => void;
  price: number;
  onChangePrice: (val: number) => void;
  error: string | null;
  creating: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export default function SinglePlotModal({
  coords,
  sections,
  sectionId,
  onChangeSection,
  plotNumber,
  onChangePlotNumber,
  rowLabel,
  onChangeRowLabel,
  widthFt,
  onChangeWidthFt,
  lengthFt,
  onChangeLengthFt,
  rotationDeg,
  onChangeRotationDeg,
  price,
  onChangePrice,
  error,
  creating,
  onSubmit,
  onCancel,
}: SinglePlotModalProps) {
  return (
    <div className="absolute inset-0 z-20 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-4 shadow-2xl space-y-3 text-xs"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">
            Add Single Plot to Section
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-white"
          >
            Cancel
          </button>
        </div>
        <p className="text-[11px] text-slate-400 font-mono">
          GPS: {coords[1].toFixed(6)}°, {coords[0].toFixed(6)}°
        </p>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Section
          </label>
          <select
            value={sectionId}
            onChange={(e) => onChangeSection(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
          >
            {sections.map((s) => (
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
              value={plotNumber}
              onChange={(e) => onChangePlotNumber(e.target.value)}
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
              value={rowLabel}
              onChange={(e) => onChangeRowLabel(e.target.value)}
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
              value={widthFt}
              onChange={(e) => onChangeWidthFt(Number(e.target.value))}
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
              value={lengthFt}
              onChange={(e) => onChangeLengthFt(Number(e.target.value))}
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
              value={rotationDeg}
              onChange={(e) => onChangeRotationDeg(Number(e.target.value))}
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
            value={price}
            onChange={(e) => onChangePrice(Number(e.target.value))}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-[11px] text-rose-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={creating}
          className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 transition cursor-pointer disabled:opacity-60"
        >
          {creating ? "Saving..." : "Place Plot Polygon"}
        </button>
      </form>
    </div>
  );
}
