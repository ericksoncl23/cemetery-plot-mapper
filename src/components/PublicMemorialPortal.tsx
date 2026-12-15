"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  Calendar,
  Camera,
  ChevronLeft,
  Compass,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  PanelLeftOpen,
  Phone,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import CemeteryMap from "@/components/CemeteryMap";
import {
  buildExternalMapsUrl,
  useLiveGps,
} from "@/components/map/useLiveGps";
import {
  buildWalkingRoute,
  getConfiguredResetBounds,
  resolveCemeteryEntrances,
} from "@/lib/geo";
import {
  CemeteryOverview,
  IntermentRecord,
  PLOT_STATUS_META,
  PLOT_TYPE_LABELS,
  PlotRecord,
} from "@/lib/types";

interface MemorialSearchEntry {
  interment: IntermentRecord;
  plot: PlotRecord;
}

export default function PublicMemorialPortal() {
  const [cemetery, setCemetery] = useState<CemeteryOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const [portalMode, setPortalMode] = useState<"MEMORIALS" | "AVAILABLE">(
    "MEMORIALS"
  );
  const [query, setQuery] = useState("");
  const [veteransOnly, setVeteransOnly] = useState(false);
  const [sectionFilter, setSectionFilter] = useState("ALL");

  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  const [selectedIntermentId, setSelectedIntermentId] = useState<string | null>(
    null
  );
  const [showDirections, setShowDirections] = useState(true);
  const [isSearchCollapsed, setIsSearchCollapsed] = useState(false);
  const [photoLightboxOpen, setPhotoLightboxOpen] = useState(false);
  const [flyToTarget, setFlyToTarget] = useState<{
    lng: number;
    lat: number;
    zoom?: number;
    ts: number;
  } | null>(null);

  const [selectedPlotDetail, setSelectedPlotDetail] =
    useState<PlotRecord | null>(null);

  useEffect(() => {
    fetch("/api/cemetery?mode=public&slim=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: CemeteryOverview) => {
        setCemetery(data);
        if (data?.name && typeof document !== "undefined") {
          document.title = `${data.name} — Grave Search & Memorials`;
        }
      })
      .finally(() => setLoading(false));
  }, []);

  // On-demand full plot details (obituary, epitaph, etc.) when a plot is selected
  useEffect(() => {
    if (!selectedPlotId) {
      setSelectedPlotDetail(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/plots/${selectedPlotId}?mode=public`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((detail: PlotRecord | null) => {
        if (!cancelled && detail) {
          setSelectedPlotDetail(detail);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedPlotId]);

  const activeEntrances = useMemo(
    () => (cemetery ? resolveCemeteryEntrances(cemetery) : []),
    [cemetery]
  );

  const configuredResetBounds = useMemo(
    () => (cemetery ? getConfiguredResetBounds(cemetery) : null),
    [cemetery]
  );

  const memorialEntries = useMemo<MemorialSearchEntry[]>(() => {
    if (!cemetery) return [];
    const list: MemorialSearchEntry[] = [];
    for (const plot of cemetery.plots) {
      if (sectionFilter !== "ALL" && plot.sectionId !== sectionFilter) continue;
      for (const interment of plot.interments) {
        if (veteransOnly && !interment.isVeteran) continue;
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          const hay = [
            interment.firstName,
            interment.middleName,
            interment.lastName,
            interment.maidenName,
            interment.birthDate,
            interment.deathDate,
            interment.veteranBranch,
            plot.plotNumber,
            plot.section?.name,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) continue;
        }
        list.push({ interment, plot });
      }
    }
    return list.sort((a, b) =>
      a.interment.lastName.localeCompare(b.interment.lastName)
    );
  }, [cemetery, query, veteransOnly, sectionFilter]);

  const availablePlots = useMemo(() => {
    if (!cemetery) return [];
    return cemetery.plots.filter((p) => {
      if (p.status !== "AVAILABLE") return false;
      if (sectionFilter !== "ALL" && p.sectionId !== sectionFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return (
          p.plotNumber.toLowerCase().includes(q) ||
          (p.section?.name || "").toLowerCase().includes(q) ||
          p.plotType.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cemetery, sectionFilter, query]);

  const matchedPlotIds = useMemo(() => {
    if (portalMode === "AVAILABLE") {
      return new Set(availablePlots.map((p) => p.id));
    }
    if (!query.trim() && !veteransOnly && sectionFilter === "ALL") {
      return null;
    }
    return new Set(memorialEntries.map((e) => e.plot.id));
  }, [
    portalMode,
    availablePlots,
    memorialEntries,
    query,
    veteransOnly,
    sectionFilter,
  ]);

  const selectedPlot = useMemo(() => {
    if (selectedPlotDetail && selectedPlotDetail.id === selectedPlotId) {
      return selectedPlotDetail;
    }
    return cemetery?.plots.find((p) => p.id === selectedPlotId) || null;
  }, [cemetery, selectedPlotId, selectedPlotDetail]);

  const liveGps = useLiveGps(
    selectedPlot ? { lat: selectedPlot.lat, lng: selectedPlot.lng } : null
  );

  const activeMemorial = useMemo(() => {
    if (!selectedPlot) return null;
    if (selectedIntermentId) {
      const exact = selectedPlot.interments.find(
        (i) => i.id === selectedIntermentId
      );
      if (exact) return exact;
    }
    return selectedPlot.interments[0] || null;
  }, [selectedPlot, selectedIntermentId]);

  const walkingRoute = useMemo(() => {
    if (!cemetery || !selectedPlot || !showDirections) return null;
    const built = buildWalkingRoute(
      selectedPlot.lng,
      selectedPlot.lat,
      selectedPlot.section?.name,
      selectedPlot.rowLabel,
      selectedPlot.plotNumber,
      {
        targetPlot: selectedPlot,
        allPlots: cemetery.plots,
        entrances: activeEntrances,
      }
    );
    return {
      ...built,
      targetPlot: selectedPlot,
    };
  }, [cemetery, selectedPlot, showDirections, activeEntrances]);

  if (loading || !cemetery) {
    return (
      <div className="h-dvh w-full bg-slate-950 flex items-center justify-center text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <Compass className="w-8 h-8 text-emerald-400 animate-spin" />
          <p className="text-sm">Loading Public Memorial Directory...</p>
        </div>
      </div>
    );
  }

  const formattedLocationLine = [
    [
      cemetery.address,
      cemetery.city,
      [cemetery.state, cemetery.zip].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(", "),
    cemetery.hours,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <div className="h-dvh w-full flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Visitor Top Header */}
      <header className="min-h-14 py-2 shrink-0 border-b border-slate-800 bg-slate-950 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-slate-950 font-black shadow-sm shrink-0">
            <Compass className="w-5 h-5" />
          </div>
          <div className="truncate">
            <h1 className="text-xs sm:text-base font-bold text-white truncate">
              {cemetery.name} — Grave Search & Memorials
            </h1>
            {formattedLocationLine && (
              <p className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">
                {formattedLocationLine}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {cemetery.phone && (
            <a
              href={`tel:${cemetery.phone.replace(/[^0-9+]/g, "")}`}
              className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white bg-slate-900 border border-slate-800 rounded-xl px-2.5 sm:px-3 py-1.5"
              title={`Call ${cemetery.phone}`}
            >
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden md:inline">{cemetery.phone}</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setIsSearchCollapsed((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              isSearchCollapsed
                ? "bg-emerald-500 hover:bg-emerald-400 border-emerald-400 text-slate-950 shadow"
                : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
            }`}
          >
            {isSearchCollapsed ? (
              <>
                <PanelLeftOpen className="w-3.5 h-3.5" />
                <span>Search</span>
              </>
            ) : (
              <>
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Collapse Search</span>
                <span className="sm:hidden">Map</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Split View */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Visitor Directory (Collapsible) */}
        {!isSearchCollapsed && (
          <aside className="w-full lg:w-[410px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-950 flex flex-col max-h-[42dvh] lg:max-h-none min-h-0">
            <div className="p-3.5 border-b border-slate-800 space-y-3 bg-slate-900/35">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Grave & Plot Search
                </span>
                <button
                  type="button"
                  onClick={() => setIsSearchCollapsed(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:text-white transition cursor-pointer"
                  title="Collapse search panel"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Hide</span>
                </button>
              </div>

              {/* Portal Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPortalMode("MEMORIALS")}
                className={`py-1.5 rounded-lg font-medium transition ${
                  portalMode === "MEMORIALS"
                    ? "bg-emerald-500 text-slate-950 font-semibold"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Memorial Lookup ({memorialEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setPortalMode("AVAILABLE")}
                className={`py-1.5 rounded-lg font-medium transition ${
                  portalMode === "AVAILABLE"
                    ? "bg-emerald-500 text-slate-950 font-semibold"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Available Plots ({availablePlots.length})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  portalMode === "MEMORIALS"
                    ? "Search surname, given name, maiden name, year..."
                    : "Filter available plots by section or type..."
                }
                className="w-full rounded-xl bg-slate-900 border border-slate-700/80 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {/* Filters */}
            <div className="flex items-center gap-2 min-w-0">
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="flex-1 min-w-0 w-full truncate rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="ALL">All Cemetery Blocks</option>
                {cemetery.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              {portalMode === "MEMORIALS" && (
                <button
                  type="button"
                  onClick={() => setVeteransOnly((v) => !v)}
                  className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition cursor-pointer ${
                    veteransOnly
                      ? "bg-indigo-500/20 border-indigo-400 text-indigo-200"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
                  }`}
                >
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>Veterans Roll</span>
                </button>
              )}
            </div>
          </div>

          {/* Directory Results */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {portalMode === "MEMORIALS" ? (
              memorialEntries.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">
                  <BookOpen className="w-7 h-7 mx-auto mb-2 text-slate-600" />
                  No matching memorial records found.
                </div>
              ) : (
                memorialEntries.map(({ interment, plot }) => {
                  const active =
                    selectedPlotId === plot.id &&
                    selectedIntermentId === interment.id;
                  return (
                    <button
                      key={interment.id}
                      type="button"
                      onClick={() => {
                        setSelectedPlotId(plot.id);
                        setSelectedIntermentId(interment.id);
                        setIsSearchCollapsed(true);
                        if (!showDirections) {
                          setFlyToTarget({
                            lng: plot.lng,
                            lat: plot.lat,
                            zoom: 20.6,
                            ts: Date.now(),
                          });
                        }
                      }}
                      className={`w-full text-left rounded-2xl p-3.5 border transition cursor-pointer ${
                        active
                          ? "bg-slate-800/95 border-emerald-400/60 shadow-lg"
                          : "bg-slate-900/60 hover:bg-slate-900 border-slate-800/90"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {plot.headstonePhotoUrl && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={plot.headstonePhotoUrl}
                              alt={`${interment.firstName} ${interment.lastName}`}
                              className="w-11 h-11 rounded-lg object-cover border border-slate-700 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {interment.lastName}, {interment.firstName}{" "}
                              {interment.middleName || ""}
                            </div>
                            {interment.maidenName && (
                              <div className="text-[11px] text-slate-400">
                                née {interment.maidenName}
                              </div>
                            )}
                          </div>
                        </div>
                        {interment.isVeteran && (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 px-2 py-0.5 text-[10.5px] text-indigo-200 font-semibold">
                            ★ Veteran
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span>
                          {interment.birthDate?.slice(0, 4) || "—"} –{" "}
                          {interment.deathDate?.slice(0, 4) || "—"}
                        </span>
                        <span className="text-slate-600">•</span>
                        <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300 font-medium">
                          {plot.section?.name} ({plot.plotNumber})
                        </span>
                      </div>

                      {interment.epitaph && (
                        <p className="mt-2 text-[11.5px] italic text-slate-300 line-clamp-1">
                          “{interment.epitaph}”
                        </p>
                      )}
                    </button>
                  );
                })
              )
            ) : (
              availablePlots.slice(0, 100).map((plot) => {
                const active = selectedPlotId === plot.id;
                return (
                  <button
                    key={plot.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlotId(plot.id);
                      setSelectedIntermentId(null);
                      setIsSearchCollapsed(true);
                      if (!showDirections) {
                        setFlyToTarget({
                          lng: plot.lng,
                          lat: plot.lat,
                          zoom: 20.6,
                          ts: Date.now(),
                        });
                      }
                    }}
                    className={`w-full text-left rounded-2xl p-3 border transition cursor-pointer ${
                      active
                        ? "bg-slate-800/95 border-emerald-400/60"
                        : "bg-slate-900/60 hover:bg-slate-900 border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-xs text-white flex items-center gap-1.5">
                        <span>{plot.plotNumber}</span>
                        {plot.headstonePhotoUrl && (
                          <Camera
                            className="w-3.5 h-3.5 text-emerald-400"
                            aria-label="Has plot photo"
                          />
                        )}
                      </span>
                      <span className="text-xs font-bold text-emerald-400">
                        ${plot.price.toLocaleString()}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between">
                      <span>
                        {plot.section?.name} • Row {plot.rowLabel}
                      </span>
                      <span>
                        {PLOT_TYPE_LABELS[plot.plotType] || plot.plotType} (Cap.{" "}
                        {plot.capacity})
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          </aside>
        )}

        {/* Right Interactive Map + Floating Memorial Tribute Card */}
        <main className="flex-1 relative min-w-0 min-h-0">
          {isSearchCollapsed && (
            <button
              type="button"
              onClick={() => setIsSearchCollapsed(false)}
              className="absolute top-14 left-3 z-10 inline-flex items-center gap-1.5 rounded-xl bg-slate-900/92 hover:bg-slate-800 border border-slate-700/80 px-3 py-2 text-xs font-semibold text-emerald-300 shadow-xl backdrop-blur-md transition cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search Directory</span>
            </button>
          )}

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
              setSelectedIntermentId(null);
              setPhotoLightboxOpen(false);
              if (id) {
                setShowDirections(true);
                setIsSearchCollapsed(true);
              }
            }}
            toolMode="SELECT"
            onChangeToolMode={() => {}}
            walkingRoute={walkingRoute}
            flyToTarget={flyToTarget}
            rightOverlayPadding={selectedPlot ? 410 : 0}
            userLocation={liveGps.location}
            readOnlyVisitorMode
          />

          {/* Selected Memorial / Plot Tribute Overlay */}
          {selectedPlot && (
            <div className="absolute bottom-3 left-3 right-3 sm:left-auto sm:bottom-auto sm:top-3 sm:w-96 max-h-[45dvh] sm:max-h-[calc(100%-60px)] z-20 overflow-y-auto rounded-2xl bg-slate-900/96 border border-slate-700/80 p-3.5 sm:p-4 shadow-2xl backdrop-blur-md space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    {selectedPlot.section?.name} • Row {selectedPlot.rowLabel}
                  </span>
                  <h2 className="text-base font-bold text-white mt-0.5">
                    {activeMemorial
                      ? `${activeMemorial.firstName} ${
                          activeMemorial.middleName
                            ? `${activeMemorial.middleName} `
                            : ""
                        }${activeMemorial.lastName}`
                      : `Plot ${selectedPlot.plotNumber}`}
                  </h2>
                  <p className="text-[11px] text-slate-400 font-mono">
                    Plot {selectedPlot.plotNumber}
                    {selectedPlot.monumentType
                      ? ` • ${selectedPlot.monumentType}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoLightboxOpen(false);
                    setSelectedPlotId(null);
                  }}
                  className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded-lg bg-slate-800"
                >
                  Close
                </button>
              </div>

              {selectedPlot.headstonePhotoUrl && (
                <button
                  type="button"
                  onClick={() => setPhotoLightboxOpen(true)}
                  className="relative group block w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950 cursor-pointer"
                  title="Click to enlarge plot photo"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedPlot.headstonePhotoUrl}
                    alt={
                      activeMemorial
                        ? `${activeMemorial.firstName} ${activeMemorial.lastName} — Plot ${selectedPlot.plotNumber}`
                        : `Plot ${selectedPlot.plotNumber}`
                    }
                    className="w-full h-48 object-cover group-hover:scale-[1.02] transition duration-200"
                  />
                  <span className="absolute bottom-2 right-2 rounded-md bg-slate-950/80 border border-white/15 px-2 py-0.5 text-[10px] text-slate-200">
                    Tap to enlarge
                  </span>
                </button>
              )}

              {activeMemorial ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      Born {activeMemorial.birthDate || "Unknown"} • Passed{" "}
                      {activeMemorial.deathDate || "Unknown"}
                    </span>
                  </div>

                  {activeMemorial.isVeteran && (
                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/20 border border-indigo-400/40 px-2.5 py-1 text-[11px] text-indigo-200 font-medium">
                      <Award className="w-3.5 h-3.5" />
                      <span>
                        {activeMemorial.veteranBranch ||
                          "United States Armed Forces Veteran"}
                      </span>
                    </div>
                  )}

                  {activeMemorial.epitaph && (
                    <blockquote className="rounded-xl bg-slate-950/80 border-l-2 border-emerald-400 p-2.5 italic text-slate-200 text-xs">
                      “{activeMemorial.epitaph}”
                    </blockquote>
                  )}

                  {activeMemorial.obituary && (
                    <p className="text-slate-300 leading-relaxed text-xs">
                      {activeMemorial.obituary}
                    </p>
                  )}

                  {selectedPlot.interments.length > 1 && (
                    <div className="pt-2 border-t border-slate-800">
                      <span className="block text-[10.5px] uppercase tracking-wider text-slate-400 mb-1.5">
                        Companion / Family Plot Interments
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedPlot.interments.map((person) => (
                          <button
                            key={person.id}
                            type="button"
                            onClick={() => setSelectedIntermentId(person.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                              activeMemorial.id === person.id
                                ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                                : "bg-slate-800 border-slate-700 text-slate-300"
                            }`}
                          >
                            {person.firstName} {person.lastName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : selectedPlot.status === "AVAILABLE" ? (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Available Plot</span>
                    </span>
                    <span className="text-sm font-bold text-white">
                      ${selectedPlot.price.toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    {PLOT_TYPE_LABELS[selectedPlot.plotType] ||
                      selectedPlot.plotType}{" "}
                    • {selectedPlot.widthFt} ft × {selectedPlot.lengthFt} ft •
                    Capacity: up to {selectedPlot.capacity} interment(s).
                  </p>
                  {(cemetery.phone || cemetery.email || cemetery.address) && (
                    <p className="text-[11px] text-slate-400">
                      Contact cemetery office
                      {cemetery.phone || cemetery.email
                        ? ` at ${[cemetery.phone, cemetery.email].filter(Boolean).join(" or ")}`
                        : ""}
                      {cemetery.address
                        ? ` (${[cemetery.address, cemetery.city, cemetery.state].filter(Boolean).join(", ")})`
                        : ""}
                      .
                    </p>
                  )}
                </div>
              ) : (
                <div
                  className={`rounded-xl border p-3 space-y-1 ${
                    selectedPlot.status === "RESERVED"
                      ? "bg-amber-500/10 border-amber-500/30"
                      : selectedPlot.status === "MAINTENANCE"
                        ? "bg-rose-500/10 border-rose-500/30"
                        : "bg-blue-500/10 border-blue-500/30"
                  }`}
                >
                  <div
                    className={`font-semibold ${
                      selectedPlot.status === "RESERVED"
                        ? "text-amber-300"
                        : selectedPlot.status === "MAINTENANCE"
                          ? "text-rose-300"
                          : "text-blue-300"
                    }`}
                  >
                    {PLOT_STATUS_META[selectedPlot.status]?.label ||
                      selectedPlot.status}
                  </div>
                  <p className="text-[11px] text-slate-300">
                    {PLOT_TYPE_LABELS[selectedPlot.plotType] ||
                      selectedPlot.plotType}{" "}
                    • {selectedPlot.widthFt} ft × {selectedPlot.lengthFt} ft
                  </p>
                </div>
              )}

              {/* Walk-to-Plot GPS / Gate Directions */}
              <div className="rounded-xl bg-sky-950/45 border border-sky-500/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Walk-to-Plot GPS</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDirections((v) => !v)}
                    className="text-[11px] text-sky-300 hover:underline cursor-pointer"
                  >
                    {showDirections ? "Hide Path" : "Show Path"}
                  </button>
                </div>

                {/* Live Browser GPS Guidance */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      liveGps.tracking
                        ? liveGps.stopTracking()
                        : liveGps.startTracking()
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                      liveGps.tracking
                        ? "bg-blue-500 text-white shadow-sm"
                        : "bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/40"
                    }`}
                  >
                    <LocateFixed
                      className={`w-3.5 h-3.5 ${liveGps.tracking ? "animate-pulse" : ""}`}
                    />
                    <span>
                      {liveGps.tracking ? "Stop Live GPS" : "Start Live GPS"}
                    </span>
                  </button>

                  <a
                    href={buildExternalMapsUrl(
                      selectedPlot.lat,
                      selectedPlot.lng,
                      "google"
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1.5 text-[11px] font-medium text-slate-200"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>

                  <a
                    href={buildExternalMapsUrl(
                      selectedPlot.lat,
                      selectedPlot.lng,
                      "apple"
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1.5 text-[11px] font-medium text-slate-200"
                  >
                    <span>Apple Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {liveGps.error && (
                  <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    {liveGps.error}
                  </div>
                )}

                {liveGps.tracking && liveGps.guidance && (
                  <div className="rounded-lg bg-blue-950/70 border border-blue-400/40 px-2.5 py-2 space-y-0.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-blue-100">
                      <span>
                        {liveGps.guidance.distanceFt < 15
                          ? "You have arrived at this plot!"
                          : `${Math.round(liveGps.guidance.distanceFt)} ft away (${liveGps.guidance.cardinal})`}
                      </span>
                      <span className="font-mono text-[10px] text-blue-300">
                        {Math.round(liveGps.guidance.bearingDeg)}°
                      </span>
                    </div>
                    <div className="text-[10px] text-blue-300/90 flex items-center justify-between">
                      <span>
                        GPS accuracy ±{liveGps.location?.accuracyMeters ?? 0} m
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!liveGps.location) return;
                          setFlyToTarget({
                            lng: liveGps.location.lng,
                            lat: liveGps.location.lat,
                            zoom: 20.5,
                            ts: Date.now(),
                          });
                        }}
                        className="underline hover:text-white cursor-pointer"
                      >
                        Center on me
                      </button>
                    </div>
                  </div>
                )}

                {walkingRoute && (
                  <>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-200">
                      <span className="font-bold text-white">
                        {walkingRoute.totalDistanceFt} ft from{" "}
                        {walkingRoute.entrance.name}
                      </span>
                      <span>•</span>
                      <span>~{walkingRoute.estimatedMinutes} min walk</span>
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
                      {walkingRoute.steps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                  </>
                )}
              </div>
            </div>
          )}
          {/* Full-Screen Visitor Photo Lightbox */}
          {photoLightboxOpen && selectedPlot?.headstonePhotoUrl && (
            <div
              onClick={() => setPhotoLightboxOpen(false)}
              className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative max-w-3xl w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-700 shadow-2xl"
              >
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800">
                  <div>
                    <div className="font-bold text-sm text-white">
                      {activeMemorial
                        ? `${activeMemorial.firstName} ${activeMemorial.lastName}`
                        : `Plot ${selectedPlot.plotNumber}`}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {selectedPlot.section?.name} • Plot{" "}
                      {selectedPlot.plotNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPhotoLightboxOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedPlot.headstonePhotoUrl}
                  alt={`Plot ${selectedPlot.plotNumber}`}
                  className="w-full max-h-[80vh] object-contain bg-slate-950"
                />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
