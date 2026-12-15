"use client";

import React, { useEffect, useState } from "react";
import { Database, Download, HardDrive, Image as ImageIcon, RefreshCw } from "lucide-react";

interface BackupHealth {
  dbPath: string;
  dbSizeBytes: number;
  mediaCount: number;
  mediaBytes: number;
  counts: {
    sections: number;
    plots: number;
    interments: number;
    deeds: number;
    auditLogs: number;
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BackupPanel() {
  const [health, setHealth] = useState<BackupHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/backup?format=status", { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Unable to load backup status");
      }
      setHealth(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch("/api/backup", { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Backup download failed");
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const match = cd.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] || `plot-mapper-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-emerald-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Database & Media Backups
          </h3>
        </div>
        <button
          type="button"
          onClick={loadHealth}
          disabled={loading}
          className="text-slate-400 hover:text-white p-1 rounded"
          title="Refresh backup status"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <p className="text-[11px] text-slate-400 leading-relaxed">
        Download a verified ZIP archive containing the SQLite database snapshot,
        portable JSON export, headstone photos, and SHA-256 manifest. For
        scheduled server backups, run{" "}
        <code className="text-emerald-300 bg-slate-950 px-1 py-0.5 rounded">
          npm run backup
        </code>
        .
      </p>

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      {health && (
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Database className="w-3 h-3 text-sky-400" />
              <span>SQLite DB</span>
            </div>
            <div className="text-sm font-semibold text-white mt-0.5">
              {formatBytes(health.dbSizeBytes)}
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {health.counts.plots} plots · {health.counts.interments} interments
            </div>
          </div>
          <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
            <div className="flex items-center gap-1.5 text-slate-400">
              <ImageIcon className="w-3 h-3 text-amber-400" />
              <span>Headstone Media</span>
            </div>
            <div className="text-sm font-semibold text-white mt-0.5">
              {health.mediaCount} {health.mediaCount === 1 ? "file" : "files"}
            </div>
            <div className="text-[10px] text-slate-500">
              {formatBytes(health.mediaBytes)} total
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleDownload}
        disabled={downloading}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold px-3 py-2 transition-colors"
      >
        <Download className="w-3.5 h-3.5" />
        {downloading ? "Building Backup Archive..." : "Download Full Backup (.zip)"}
      </button>
    </div>
  );
}
