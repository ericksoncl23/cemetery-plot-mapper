"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClipboardList, RefreshCw, X } from "lucide-react";

interface AuditEntry {
  id: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: string;
}

interface AuditLogModalProps {
  onClose: () => void;
}

const ACTION_COLORS: Record<string, string> = {
  CREATE: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  BATCH_CREATE: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  UPDATE: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  MOVE: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  DELETE: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  BACKUP: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  AUTH: "bg-slate-700/60 text-slate-300 border-slate-600",
};

export default function AuditLogModal({ onClose }: AuditLogModalProps) {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [entityType, setEntityType] = useState("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "80" });
      if (entityType !== "ALL") qs.set("entityType", entityType);
      const res = await fetch(`/api/audit?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } finally {
      setLoading(false);
    }
  }, [entityType]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[82dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden text-xs"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Staff Audit Trail</h3>
              <p className="text-[11px] text-slate-400">
                Immutable history of plot moves, deeds, interments, and admin changes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
            >
              <option value="ALL">All Entities</option>
              <option value="PLOT">Plots</option>
              <option value="SECTION">Sections</option>
              <option value="INTERMENT">Interments</option>
              <option value="DEED">Deeds</option>
              <option value="STAFF_USER">Staff & Auth</option>
              <option value="SYSTEM">System / Backups</option>
            </select>
            <button
              type="button"
              onClick={loadLogs}
              disabled={loading}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              title="Refresh audit log"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
          {loading ? (
            <div className="p-8 text-center text-slate-400">
              Loading audit trail...
            </div>
          ) : logs.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              No audit events recorded yet for this filter.
            </div>
          ) : (
            logs.map((entry) => {
              const hasDiff = Boolean(entry.beforeJson || entry.afterJson);
              const isExpanded = expandedId === entry.id;
              return (
                <div key={entry.id} className="px-4 py-2.5 hover:bg-slate-800/35">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                            ACTION_COLORS[entry.action] ||
                            "bg-slate-800 text-slate-300 border-slate-700"
                          }`}
                        >
                          {entry.action}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {entry.entityType}
                        </span>
                        <span className="text-slate-200 font-medium">
                          {entry.summary}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        {entry.actorName} ({entry.actorEmail}) •{" "}
                        {new Date(entry.createdAt).toLocaleString()}
                      </div>
                    </div>
                    {hasDiff && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : entry.id)
                        }
                        className="shrink-0 text-[10.5px] text-cyan-300 hover:underline cursor-pointer"
                      >
                        {isExpanded ? "Hide diff" : "Inspect"}
                      </button>
                    )}
                  </div>

                  {isExpanded && hasDiff && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {entry.beforeJson && (
                        <pre className="rounded-lg bg-slate-950 border border-rose-500/20 p-2 text-[10px] text-rose-200/90 overflow-x-auto">
                          Before: {entry.beforeJson}
                        </pre>
                      )}
                      {entry.afterJson && (
                        <pre className="rounded-lg bg-slate-950 border border-emerald-500/20 p-2 text-[10px] text-emerald-200/90 overflow-x-auto">
                          After: {entry.afterJson}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
