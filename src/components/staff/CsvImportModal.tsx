"use client";

import React from "react";
import { Download } from "lucide-react";

interface CsvImportModalProps {
  csvText: string;
  onChangeCsvText: (val: string) => void;
  importFeedback: string | null;
  importingCsv: boolean;
  onDownloadTemplate: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export default function CsvImportModal({
  csvText,
  onChangeCsvText,
  importFeedback,
  importingCsv,
  onDownloadTemplate,
  onSubmit,
  onClose,
}: CsvImportModalProps) {
  return (
    <div className="absolute inset-0 z-20 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 p-4 shadow-2xl space-y-3 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              Bulk Import Plots, Burials & Deeds (CSV)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Matches <code className="text-cyan-300">PlotNumber</code> or{" "}
              <code className="text-cyan-300">Block, Row, Lot, Grave</code>.
              Include only the columns you need — all overview, burial, and deed
              fields are supported.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
              onClick={onDownloadTemplate}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 px-2 py-1 text-[10.5px] font-semibold text-cyan-300 transition cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Download Full Template (.csv)</span>
            </button>
          </div>
          <div className="leading-relaxed text-slate-400">
            <strong className="text-emerald-300">Overview:</strong> Status,
            PlotType, Price, Capacity, MonumentType, Notes, WidthFt, LengthFt,
            RotationDeg
            <br />
            <strong className="text-blue-300">Burial:</strong> FirstName,
            MiddleName, LastName, MaidenName, Suffix, BirthDate, DeathDate,
            BurialDate, IntermentType, Veteran, VeteranBranch, FuneralHome,
            Epitaph, Obituary, IsPublic
            <br />
            <strong className="text-amber-300">Deed:</strong> DeedNumber,
            DeedOwner, OwnerPhone, OwnerEmail, OwnerAddress, PurchaseDate,
            PurchasePrice, DeedStatus, DeedNotes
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
                  onChangeCsvText(reader.result);
                }
              };
              reader.readAsText(file);
            }}
            className="w-full text-[11px] text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-300 hover:file:bg-slate-700 mb-2"
          />
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => onChangeCsvText(e.target.value)}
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
            onClick={onClose}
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
  );
}
